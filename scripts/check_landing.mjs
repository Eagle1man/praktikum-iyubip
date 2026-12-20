#!/usr/bin/env node
/**
 * Smoke-check for Layer 4 landing/SaaS shell + Layer 5 documentation module.
 * Node 20+ ESM, stdlib only. No package installs, no network calls except localhost.
 *
 * Usage:
 *   node scripts/check_landing.mjs --base http://localhost:4193 --out-dir <dir> [--no-shots] [--chrome <path>]
 */
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const DEFAULT_BASE = "http://localhost:4193";
const DEFAULT_OUT = path.join(os.tmpdir(), "layer4-qa");
const DEFAULT_CHROME_WIN = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

function parseArgs(argv) {
  const args = {
    base: DEFAULT_BASE,
    chrome: "",
    outDir: DEFAULT_OUT,
    shots: true,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--base") args.base = argv[++i] ?? args.base;
    else if (a.startsWith("--base=")) args.base = a.slice("--base=".length);
    else if (a === "--chrome") args.chrome = argv[++i] ?? "";
    else if (a.startsWith("--chrome=")) args.chrome = a.slice("--chrome=".length);
    else if (a === "--out-dir") args.outDir = argv[++i] ?? args.outDir;
    else if (a.startsWith("--out-dir=")) args.outDir = a.slice("--out-dir=".length);
    else if (a === "--no-shots") args.shots = false;
    else if (a === "--help" || a === "-h") {
      console.log("Usage: node scripts/check_landing.mjs [--base URL] [--chrome PATH] [--out-dir DIR] [--no-shots]");
      process.exit(0);
    } else {
      console.error(`Unknown arg: ${a}`);
      process.exit(2);
    }
  }
  args.base = args.base.replace(/\/+$/, "");
  return args;
}

function existsFile(p) {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

function findChrome(explicit) {
  const candidates = [];
  if (explicit) candidates.push(explicit);
  if (process.env.CHROME_PATH) candidates.push(process.env.CHROME_PATH);
  candidates.push(DEFAULT_CHROME_WIN);
  // Common alt locations on Windows
  const localApp = process.env.LOCALAPPDATA;
  if (localApp) {
    candidates.push(path.join(localApp, "Google", "Chrome", "Application", "chrome.exe"));
  }
  const pf86 = process.env["ProgramFiles(x86)"];
  if (pf86) {
    candidates.push(path.join(pf86, "Google", "Chrome", "Application", "chrome.exe"));
  }
  for (const c of candidates) {
    if (c && existsFile(c)) return c;
  }
  // Try PATH lookup via `where` (Windows) / `which` (unix) without shell pipes.
  const whichCmd = process.platform === "win32" ? "where" : "which";
  const names = process.platform === "win32"
    ? ["chrome.exe", "google-chrome.exe", "msedge.exe"]
    : ["google-chrome", "google-chrome-stable", "chromium-browser", "chromium", "chrome"];
  for (const name of names) {
    const r = spawnSync(whichCmd, [name], { encoding: "utf8", timeout: 5000 });
    if (r.status === 0 && r.stdout) {
      const line = r.stdout.split(/\r?\n/).map((s) => s.trim()).find(Boolean);
      if (line && existsFile(line)) return line;
    }
  }
  return explicit || DEFAULT_CHROME_WIN;
}

function chromeVersion(chromePath) {
  const r = spawnSync(chromePath, ["--version"], { encoding: "utf8", timeout: 15000 });
  if (r.status === 0) return (r.stdout || r.stderr || "").trim();
  return `(version unavailable: ${r.error ? r.error.message : `exit ${r.status}`})`;
}

// Таймауты Chrome: dump-dom/скриншоты могут тормозить под параллельной нагрузкой,
// поэтому даём запас (90s) и один ретрай на transient-сбой. virtual-time-budget
// оставляем достаточным для рендера JS-страниц.
const CHROME_DUMP_TIMEOUT_MS = 90000;
const CHROME_SHOT_TIMEOUT_MS = 90000;
const CHROME_VIRTUAL_TIME_BUDGET_MS = 20000;
const CHROME_RETRY_DELAY_MS = 2000;
const CHROME_MAX_ATTEMPTS = 2;

function sleepSync(ms) {
  // Синхронная пауза без зависимостей (Node 20+, stdlib).
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function isRetryableChromeFailure(r) {
  // Системные ошибки (Chrome не найден и т.п.) не ретраим — это честный FAIL.
  const code = r.errorCode || (r.error && typeof r.error === "object" && r.error.code) || null;
  if (code === "ENOENT") return false;
  const msg = typeof r.error === "string"
    ? r.error
    : ((r.error && r.error.message) || "");
  if (msg.includes("ETIMEDOUT")) return true;
  if (r.signal) return true;
  const status = r.status !== undefined ? r.status : r.exitStatus;
  if (status !== 0) return true; // non-zero exit / null under signal-timeout
  return false;
}

function formatChromeFailure(r) {
  const errMsg = typeof r.error === "string"
    ? r.error
    : (r.error && r.error.message ? r.error.message : "");
  const status = r.status !== undefined ? r.status : r.exitStatus;
  return `chrome exit=${status} signal=${r.signal ?? ""} err=${errMsg || (r.stderr || "").slice(0, 200)}`;
}

function runChromeDumpDomOnce(chromePath, url, timeoutMs) {
  const args = [
    "--headless=new",
    "--disable-gpu",
    "--enable-unsafe-swiftshader",
    "--use-angle=swiftshader",
    "--hide-scrollbars",
    `--virtual-time-budget=${CHROME_VIRTUAL_TIME_BUDGET_MS}`,
    "--dump-dom",
    url,
  ];
  const r = spawnSync(chromePath, args, {
    encoding: "utf8",
    timeout: timeoutMs,
    maxBuffer: 64 * 1024 * 1024,
    windowsHide: true,
  });
  return {
    ok: r.status === 0,
    status: r.status,
    signal: r.signal,
    error: r.error ? r.error.message : null,
    errorCode: r.error && r.error.code ? r.error.code : null,
    stdout: r.stdout || "",
    stderr: r.stderr || "",
  };
}

function runChromeDumpDom(chromePath, url, timeoutMs = CHROME_DUMP_TIMEOUT_MS) {
  let last = null;
  for (let attempt = 1; attempt <= CHROME_MAX_ATTEMPTS; attempt++) {
    last = runChromeDumpDomOnce(chromePath, url, timeoutMs);
    if (last.ok) return last;
    const retryable = isRetryableChromeFailure(last);
    if (!retryable || attempt === CHROME_MAX_ATTEMPTS) return last;
    console.warn(`[WARN] dump-dom transient failure for ${url} (attempt ${attempt}/${CHROME_MAX_ATTEMPTS}): ${formatChromeFailure(last)}; retrying in ${CHROME_RETRY_DELAY_MS}ms`);
    sleepSync(CHROME_RETRY_DELAY_MS);
  }
  return last;
}

function runChromeScreenshotOnce(chromePath, url, outFile, windowSize, timeoutMs) {
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  const args = [
    "--headless=new",
    "--disable-gpu",
    "--enable-unsafe-swiftshader",
    "--use-angle=swiftshader",
    "--hide-scrollbars",
    `--virtual-time-budget=${CHROME_VIRTUAL_TIME_BUDGET_MS}`,
    `--screenshot=${outFile}`,
    `--window-size=${windowSize}`,
    url,
  ];
  const r = spawnSync(chromePath, args, {
    encoding: "utf8",
    timeout: timeoutMs,
    maxBuffer: 16 * 1024 * 1024,
    windowsHide: true,
  });
  let size = 0;
  let exists = false;
  try {
    const st = fs.statSync(outFile);
    exists = st.isFile();
    size = st.size;
  } catch {
    // missing
  }
  return {
    ok: r.status === 0 && exists && size > 0,
    exitStatus: r.status,
    signal: r.signal,
    error: r.error ? r.error.message : null,
    errorCode: r.error && r.error.code ? r.error.code : null,
    stderr: (r.stderr || "").trim().slice(0, 500),
    file: outFile,
    exists,
    size,
  };
}

function runChromeScreenshot(chromePath, url, outFile, windowSize, timeoutMs = CHROME_SHOT_TIMEOUT_MS) {
  let last = null;
  for (let attempt = 1; attempt <= CHROME_MAX_ATTEMPTS; attempt++) {
    last = runChromeScreenshotOnce(chromePath, url, outFile, windowSize, timeoutMs);
    if (last.ok) return last;
    const retryable = isRetryableChromeFailure({ status: last.exitStatus, signal: last.signal, error: last.error ? { message: last.error, code: last.errorCode } : null });
    if (!retryable || attempt === CHROME_MAX_ATTEMPTS) return last;
    console.warn(`[WARN] screenshot transient failure for ${url} -> ${outFile} (attempt ${attempt}/${CHROME_MAX_ATTEMPTS}): exit=${last.exitStatus} signal=${last.signal ?? ""} err=${last.error ?? ""}; retrying in ${CHROME_RETRY_DELAY_MS}ms`);
    sleepSync(CHROME_RETRY_DELAY_MS);
  }
  return last;
}

async function fetchStatus(url, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, redirect: "follow" });
    // drain body to avoid leaks
    const text = await res.text();
    return { ok: true, status: res.status, length: text.length, error: null };
  } catch (e) {
    return { ok: false, status: 0, length: 0, error: e instanceof Error ? e.message : String(e) };
  } finally {
    clearTimeout(timer);
  }
}

function includesAny(haystack, needles) {
  return needles.some((n) => haystack.includes(n));
}

function record(results, name, ok, detail) {
  results.push({ name, ok, detail });
  const tag = ok ? "[OK]" : "[FAIL]";
  console.log(`${tag} ${name}${detail ? ` ? ${detail}` : ""}`);
}

function checkDom(results, route, dom, checks) {
  for (const c of checks) {
    const present = c.present !== undefined ? c.present : true;
    let found;
    if (typeof c.pattern === "string") {
      found = dom.includes(c.pattern);
    } else {
      found = c.pattern.test(dom);
    }
    const ok = present ? found : !found;
    const expectation = present ? "contains" : "does NOT contain";
    const label = typeof c.pattern === "string" ? JSON.stringify(c.pattern) : String(c.pattern);
    const detail = ok
      ? `${expectation} ${label}`
      : `expected ${expectation} ${label}`;
    record(results, `${route} :: ${c.name}`, ok, detail);
  }
}

function normalizeDom(dom) {
  // Collapse whitespace for easier debugging; keep original for checks.
  return dom.replace(/\s+/g, " ").slice(0, 500);
}

async function main() {
  const args = parseArgs(process.argv);
  const results = [];
  const screenshotResults = [];

  console.log("== Layer 4 landing smoke check ==");
  console.log(`Base:    ${args.base}`);
  console.log(`Out dir: ${args.outDir}`);
  console.log(`Shots:   ${args.shots ? "yes" : "no"}`);

  const chromePath = findChrome(args.chrome);
  console.log(`Chrome:  ${chromePath}`);
  console.log(`Chrome version: ${chromeVersion(chromePath)}`);
  console.log("");

  if (!existsFile(chromePath)) {
    record(results, "chrome", false, `Chrome not found at ${chromePath}`);
    printSummary(results, screenshotResults, args.outDir);
    process.exit(1);
  }

  fs.mkdirSync(args.outDir, { recursive: true });

  const routes = [
    {
      route: "/",
      checks: [
        { name: "has mkt-surface", pattern: "mkt-surface" },
        { name: "has <header", pattern: "<header" },
        { name: "has #features", pattern: 'id="features"' },
        { name: "has #how", pattern: 'id="how"' },
        { name: "has #scenarios", pattern: 'id="scenarios"' },
        { name: "has #audience", pattern: 'id="audience"' },
        { name: "has #contacts", pattern: 'id="contacts"' },
        { name: "has #preview", pattern: 'id="preview"' },
        { name: "has h1", pattern: "<h1" },
        { name: "has \u041f\u0440\u0430\u043a\u0442\u0438\u043a\u0423\u041c", pattern: "\u041f\u0440\u0430\u043a\u0442\u0438\u043a\u0423\u041c" },
        { name: "has \u0422\u0420\u0415\u0411\u0423\u0415\u0422 \u041f\u0420\u041e\u0412\u0415\u0420\u041a\u0418", pattern: "\u0422\u0420\u0415\u0411\u0423\u0415\u0422 \u041f\u0420\u041e\u0412\u0415\u0420\u041a\u0418" },
        { name: "no shell-rail", pattern: "shell-rail", present: false },
        { name: "has footer marker", pattern: /mkt-footer|<footer/i },
        { name: "has disclaimer \u041d\u0435 \u043c\u0435\u0434\u0438\u0446\u0438\u043d\u0441\u043a\u043e\u0435 \u0438\u0437\u0434\u0435\u043b\u0438\u0435", pattern: "\u041d\u0435 \u043c\u0435\u0434\u0438\u0446\u0438\u043d\u0441\u043a\u043e\u0435 \u0438\u0437\u0434\u0435\u043b\u0438\u0435" },
        { name: "has \u0420\u0435\u0448\u0435\u043d\u0438\u0435 \u043f\u0440\u0438\u043d\u0438\u043c\u0430\u0435\u0442 \u043f\u0440\u0435\u043f\u043e\u0434\u0430\u0432\u0430\u0442\u0435\u043b\u044c", pattern: "\u0420\u0435\u0448\u0435\u043d\u0438\u0435 \u043f\u0440\u0438\u043d\u0438\u043c\u0430\u0435\u0442 \u043f\u0440\u0435\u043f\u043e\u0434\u0430\u0432\u0430\u0442\u0435\u043b\u044c" },
        // Слой 5: промо-блок модуля документации на лендинге.
        { name: "has #documentation-promo", pattern: 'id="documentation-promo"' },
        { name: "has doc promo surface", pattern: /lp-docpromo__card|lp-docpromo/ },
        { name: "has link to /documentation", pattern: 'href="/documentation"' },
        { name: "has \u0410\u0432\u0442\u043e\u043c\u0430\u0442\u0438\u0437\u0430\u0446\u0438\u044f \u043c\u0435\u0434\u0438\u0446\u0438\u043d\u0441\u043a\u043e\u0439 \u0434\u043e\u043a\u0443\u043c\u0435\u043d\u0442\u0430\u0446\u0438\u0438", pattern: "\u0410\u0432\u0442\u043e\u043c\u0430\u0442\u0438\u0437\u0430\u0446\u0438\u044f \u043c\u0435\u0434\u0438\u0446\u0438\u043d\u0441\u043a\u043e\u0439 \u0434\u043e\u043a\u0443\u043c\u0435\u043d\u0442\u0430\u0446\u0438\u0438" },
      ],
    },
    {
      route: "/for-hospitals",
      checks: [
        { name: "has h1", pattern: "<h1" },
        { name: "has mkt-surface", pattern: "mkt-surface" },
        { name: "has \u0422\u0420\u0415\u0411\u0423\u0415\u0422 \u041f\u0420\u041e\u0412\u0415\u0420\u041a\u0418", pattern: "\u0422\u0420\u0415\u0411\u0423\u0415\u0422 \u041f\u0420\u041e\u0412\u0415\u0420\u041a\u0418" },
        { name: "has \u041d\u0435 \u043c\u0435\u0434\u0438\u0446\u0438\u043d\u0441\u043a\u043e\u0435 \u0438\u0437\u0434\u0435\u043b\u0438\u0435", pattern: "\u041d\u0435 \u043c\u0435\u0434\u0438\u0446\u0438\u043d\u0441\u043a\u043e\u0435 \u0438\u0437\u0434\u0435\u043b\u0438\u0435" },
        { name: "no shell-rail", pattern: "shell-rail", present: false },
      ],
    },
    {
      route: "/models",
      checks: [
        { name: "has app-header", pattern: "app-header" },
        { name: "has search input", pattern: /type="search"|aria-label="[^"]*\u041f\u043e\u0438\u0441\u043a/i },
        { name: "has models content (card or registry text)", pattern: /model-card|\u0420\u0435\u0435\u0441\u0442\u0440\s+\u043c\u043e\u0434\u0435\u043b\u0435\u0439|\u041b\u043e\u043a\u0430\u043b\u044c\u043d\u044b\u0435\s+\u043c\u043e\u0434\u0435\u043b\u0438|models-grid/i },
        { name: "no load error", pattern: /\u041d\u0435\s+\u0443\u0434\u0430\u043b\u043e\u0441\u044c\s+\u0437\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044c\s+\u0440\u0435\u0435\u0441\u0442\u0440|models-error__message/i, present: false },
      ],
    },
    {
      route: "/cases",
      checks: [
        { name: "has app-header", pattern: "app-header" },
        { name: "has \u0423\u0447\u0435\u0431\u043d\u044b\u0439 \u043c\u0430\u0440\u0448\u0440\u0443\u0442", pattern: "\u0423\u0447\u0435\u0431\u043d\u044b\u0439 \u043c\u0430\u0440\u0448\u0440\u0443\u0442" },
        { name: "has case cards", pattern: /case-card|cases-grid__item|cases-list__item/i },
        { name: "no error", pattern: /\u041d\u0435\s+\u0443\u0434\u0430\u043b\u043e\u0441\u044c\s+\u0437\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044c\s+\u043a\u0435\u0439\u0441\u044b|cases-callout--danger/i, present: false },
      ],
    },
    {
      // Слой 5: «Рабочий стол документов» (demo-режим, VITE_DEMO_MODE=true).
      // Дефолтная вкладка — рабочий стол (.docws), доступен без входа.
      // Оболочка сохраняет doc-page/doc-hero/doc-callout и юридические пометки.
      route: "/documentation",
      checks: [
        { name: "has app-header", pattern: "app-header" },
        { name: "has doc-page", pattern: "doc-page" },
        { name: "has doc-hero", pattern: "doc-hero" },
        { name: "has doc-callout", pattern: "doc-callout" },
        { name: "has workspace (docws)", pattern: "docws" },
        { name: "has record form", pattern: 'id="docws-record-form"' },
        // Чат-ассистент по локальным правилам: лог, ввод, отправка, быстрые запросы.
        { name: "has chat assistant", pattern: /(?=[\s\S]*\bdocws-chat\b)(?=[\s\S]*\bid="docws-chat-log")(?=[\s\S]*\brole="log")(?=[\s\S]*\bid="docws-chat-input")(?=[\s\S]*\bid="docws-chat-send")/ },
        { name: "has chat quick prompts", pattern: /(?=[\s\S]*id="docws-chat-suggestions")(?=[\s\S]*Прививка \(пример\))(?=[\s\S]*Какие формы доступны\?)/ },
        { name: "chat states local rules without cloud LLM", pattern: "детерминированным правилам, без облачных LLM" },
        // Все 4 обязательных поля записи должны присутствовать в DOM (lookahead по всему дампу).
        { name: "has record fields", pattern: /(?=[\s\S]*\bid="docws-event_date")(?=[\s\S]*\bid="docws-patient_label")(?=[\s\S]*\bid="docws-vaccine_name")(?=[\s\S]*\bid="docws-specialist")/ },
        // Поле загрузки файла: один тег input с id=docws-file и type=file (порядок атрибутов не фиксируем).
        { name: "has file input", pattern: /<input(?=[^>]*\bid="docws-file")(?=[^>]*\btype="file")[^>]*>/i },
        { name: "has generate button", pattern: "\u0421\u0444\u043e\u0440\u043c\u0438\u0440\u043e\u0432\u0430\u0442\u044c \u0447\u0435\u0440\u043d\u043e\u0432\u0438\u043a\u0438" },
        { name: "has reference tab", pattern: "\u0421\u043f\u0440\u0430\u0432\u043e\u0447\u043d\u0438\u043a" },
        { name: "has \u041d\u0435 \u043c\u0435\u0434\u0438\u0446\u0438\u043d\u0441\u043a\u043e\u0435 \u0438\u0437\u0434\u0435\u043b\u0438\u0435", pattern: "\u041d\u0435 \u043c\u0435\u0434\u0438\u0446\u0438\u043d\u0441\u043a\u043e\u0435 \u0438\u0437\u0434\u0435\u043b\u0438\u0435" },
        { name: "has \u0422\u0420\u0415\u0411\u0423\u0415\u0422 \u041f\u0420\u041e\u0412\u0415\u0420\u041a\u0418", pattern: "\u0422\u0420\u0415\u0411\u0423\u0415\u0422 \u041f\u0420\u041e\u0412\u0415\u0420\u041a\u0418" },
        // В demo workspace не должен показывать ошибку загрузки модуля.
        { name: "no workspace load error", pattern: /\u041d\u0435\s+\u0443\u0434\u0430\u043b\u043e\u0441\u044c\s+\u0437\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044c\s+\u043c\u043e\u0434\u0443\u043b\u044c\s+\u0434\u043e\u043a\u0443\u043c\u0435\u043d\u0442\u0430\u0446\u0438\u0438|docws-error/i, present: false },
        // Demo-режим: вход не требуется.
        { name: "no login prompt in demo", pattern: "\u0412\u043e\u0439\u0434\u0438\u0442\u0435, \u0447\u0442\u043e\u0431\u044b \u0440\u0430\u0431\u043e\u0442\u0430\u0442\u044c \u0441 \u0434\u043e\u043a\u0443\u043c\u0435\u043d\u0442\u0430\u043c\u0438", present: false },
      ],
    },
    {
      route: "/login",
      checks: [
        { name: "has email field", pattern: /type="email"|name="email"|id="login-email"/i },
        { name: "has password field", pattern: /type="password"|name="password"|id="login-password"/i },
        { name: "has \u041f\u0440\u0430\u043a\u0442\u0438\u043a\u0423\u041c/\u041f\u0420\u0410\u041a\u0422\u0418\u041a\u0423\u041c", pattern: /\u041f\u0440\u0430\u043a\u0442\u0438\u043a\u0423\u041c|\u041f\u0420\u0410\u041a\u0422\u0418\u041a\u0423\u041c/ },
      ],
    },
    {
      route: "/explain",
      optional: true,
      checks: [
        { name: "has app-header", pattern: "app-header" },
      ],
    },
  ];

  // 1) HTTP status checks
  console.log("## HTTP status checks");
  for (const r of routes) {
    const url = args.base + r.route;
    const res = await fetchStatus(url);
    const ok = res.ok && res.status === 200;
    const detail = res.ok ? `status=${res.status} bytes=${res.length}` : `error=${res.error}`;
    record(results, `HTTP ${r.route}`, ok, detail);
  }
  console.log("");

  // 2) DOM checks via headless Chrome dump-dom
  console.log("## DOM checks (headless Chrome --dump-dom)");
  for (const r of routes) {
    const url = args.base + r.route;
    const dump = runChromeDumpDom(chromePath, url);
    if (!dump.ok) {
      record(results, `${r.route} :: dump-dom`, false, `chrome exit=${dump.status} signal=${dump.signal ?? ""} err=${dump.error ?? dump.stderr.slice(0, 200)}`);
      // Still try to check whatever we got
    } else {
      record(results, `${r.route} :: dump-dom`, true, `dom length=${dump.stdout.length}`);
    }
    const dom = dump.stdout || "";
    if (dom.length === 0) {
      record(results, `${r.route} :: dom-not-empty`, false, "empty DOM from dump-dom");
      continue;
    }
    // Sanity: detect if we got an obvious Vite/404 error page
    const isViteNotFound = /404\s*Not\s*Found/i.test(dom) && !/mkt-surface|app-header|case-card|login-form/i.test(dom);
    if (isViteNotFound) {
      record(results, `${r.route} :: not-a-404-page`, false, "DOM looks like a 404/not-found page");
    }
    checkDom(results, r.route, dom, r.checks);
  }
  console.log("");

  // 3) Screenshots
  if (args.shots) {
    console.log("## Screenshots");
    const shots = [
      { name: "home-desktop.png", route: "/", windowSize: "1440,3600" },
      { name: "home-mobile.png", route: "/", windowSize: "390,3600" },
      { name: "for-hospitals-desktop.png", route: "/for-hospitals", windowSize: "1440,3000" },
      { name: "for-hospitals-mobile.png", route: "/for-hospitals", windowSize: "390,3200" },
      { name: "models-desktop.png", route: "/models", windowSize: "1440,1600" },
      { name: "cases-desktop.png", route: "/cases", windowSize: "1440,1600" },
      { name: "documentation-desktop.png", route: "/documentation", windowSize: "1440,3600" },
      { name: "documentation-mobile.png", route: "/documentation", windowSize: "390,3600" },
      { name: "models-mobile.png", route: "/models", windowSize: "390,1600" },
      { name: "cases-mobile.png", route: "/cases", windowSize: "390,1800" },
    ];
    for (const s of shots) {
      const outFile = path.join(args.outDir, s.name);
      const url = args.base + s.route;
      const r = runChromeScreenshot(chromePath, url, outFile, s.windowSize);
      screenshotResults.push({ ...s, ...r });
      const sizeKb = (r.size / 1024).toFixed(1);
      const ok = r.ok && r.size > 5120;
      const warnSmall = r.exists && r.size > 0 && r.size <= 5120;
      const detail = `size=${sizeKb}KB path=${outFile}${r.error ? ` error=${r.error}` : ""}${r.signal ? ` signal=${r.signal}` : ""}${r.exitStatus !== 0 ? ` exit=${r.exitStatus}` : ""}${warnSmall ? " (SMALL/possibly blank)" : ""}`;
      record(results, `screenshot ${s.name}`, ok, detail);
    }
    console.log("");
  } else {
    console.log("## Screenshots skipped (--no-shots)");
    console.log("");
  }

  printSummary(results, screenshotResults, args.outDir);
  const failed = results.filter((r) => !r.ok).length;
  process.exit(failed > 0 ? 1 : 0);
}

function printSummary(results, screenshotResults, outDir) {
  const ok = results.filter((r) => r.ok).length;
  const fail = results.filter((r) => !r.ok).length;
  console.log("== Summary ==");
  console.log(`Total: ${results.length}, OK: ${ok}, FAIL: ${fail}`);
  if (screenshotResults.length > 0) {
    console.log("Screenshots:");
    for (const s of screenshotResults) {
      const sizeKb = (s.size / 1024).toFixed(1);
      const flag = s.exists && s.size > 5120 ? "OK" : (s.exists ? "SMALL/EMPTY" : "MISSING");
      console.log(`  - ${s.name}: ${flag} (${sizeKb} KB) ${s.file}`);
    }
  } else {
    console.log(`Screenshots: none (out dir: ${outDir})`);
  }
  if (fail > 0) {
    console.log("Failures:");
    for (const r of results.filter((x) => !x.ok)) {
      console.log(`  - ${r.name}: ${r.detail}`);
    }
  }
}

main().catch((e) => {
  console.error("Fatal error:", e && e.stack ? e.stack : e);
  process.exit(1);
});
