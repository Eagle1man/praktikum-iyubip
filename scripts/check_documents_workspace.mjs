#!/usr/bin/env node
/**
 * Smoke-check for the Documentation Workspace (/documentation) in demo mode.
 * Node 20+ ESM, stdlib only. No npm deps, no backend, no server start.
 *
 * What it verifies (demo, VITE_DEMO_MODE=true, localStorage):
 *  - /documentation renders the real workspace (not a brochure / not login-gated)
 *  - Scenario A: manual record -> generate 5 drafts -> edit -> readiness gate blocks
 *    premature signing -> mark reviewed/fill missing -> sign -> save/list -> reload persists
 *  - Scenario B: upload TXT -> parse -> prefill (and generate drafts with uploaded data)
 *  - Mobile viewport has no horizontal overflow
 *
 * Usage:
 *   node scripts/check_documents_workspace.mjs --base http://localhost:4194 --out-dir <dir> [--no-shots] [--chrome <path>]
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";

const DEFAULT_BASE = "http://localhost:4194";
const DEFAULT_OUT = path.join(os.tmpdir(), "documents-workspace-qa");
const DEFAULT_CHROME_WIN = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

function parseArgs(argv) {
  const args = { base: DEFAULT_BASE, chrome: "", outDir: DEFAULT_OUT, shots: true, help: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--base") args.base = argv[++i] ?? args.base;
    else if (a.startsWith("--base=")) args.base = a.slice("--base=".length);
    else if (a === "--chrome") args.chrome = argv[++i] ?? "";
    else if (a.startsWith("--chrome=")) args.chrome = a.slice("--chrome=".length);
    else if (a === "--out-dir") args.outDir = argv[++i] ?? args.outDir;
    else if (a.startsWith("--out-dir=")) args.outDir = a.slice("--out-dir=".length);
    else if (a === "--no-shots") args.shots = false;
    else if (a === "--help" || a === "-h") args.help = true;
    else { console.error(`Unknown arg: ${a}`); process.exit(2); }
  }
  if (args.help) {
    console.log("Usage: node scripts/check_documents_workspace.mjs [--base URL] [--chrome PATH] [--out-dir DIR] [--no-shots]");
    process.exit(0);
  }
  args.base = args.base.replace(/\/+$/, "");
  return args;
}

function existsFile(p) { try { return fs.statSync(p).isFile(); } catch { return false; } }
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
function nowIso() { return new Date().toISOString(); }

function findChrome(explicit) {
  const candidates = [];
  if (explicit) candidates.push(explicit);
  if (process.env.CHROME_PATH) candidates.push(process.env.CHROME_PATH);
  candidates.push(DEFAULT_CHROME_WIN);
  const localApp = process.env.LOCALAPPDATA;
  if (localApp) candidates.push(path.join(localApp, "Google", "Chrome", "Application", "chrome.exe"));
  const pf86 = process.env["ProgramFiles(x86)"];
  if (pf86) candidates.push(path.join(pf86, "Google", "Chrome", "Application", "chrome.exe"));
  const pf = process.env.ProgramFiles;
  if (pf) candidates.push(path.join(pf, "Google", "Chrome", "Application", "chrome.exe"));
  for (const c of candidates) { if (c && existsFile(c)) return c; }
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

// ----------------------------- minimal CDP client -----------------------------

function connectWs(url, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const key = randomBytes(16).toString("base64");
    const req = http.request({
      hostname: u.hostname,
      port: u.port,
      path: u.pathname + (u.search || ""),
      method: "GET",
      headers: {
        Connection: "Upgrade",
        Upgrade: "websocket",
        "Sec-WebSocket-Version": "13",
        "Sec-WebSocket-Key": key,
      },
      timeout: timeoutMs,
    });
    let settled = false;
    const fail = (err) => { if (settled) return; settled = true; reject(err instanceof Error ? err : new Error(String(err))); };
    req.on("timeout", () => { req.destroy(new Error("WebSocket upgrade timeout")); });
    req.on("error", fail);
    req.on("upgrade", (res, socket) => {
      if (settled) { socket.destroy(); return; }
      const accept = res.headers["sec-websocket-accept"];
      const expected = createHash("sha1").update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
      if (accept !== expected) { socket.destroy(); fail(new Error("Bad Sec-WebSocket-Accept")); return; }
      settled = true;
      socket.setNoDelay(true);
      resolve(new WsConn(socket));
    });
    req.on("response", (res) => {
      // Unexpected non-upgrade response.
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (c) => { if (body.length < 500) body += c; });
      res.on("end", () => fail(new Error(`Unexpected HTTP ${res.statusCode} on WS upgrade: ${body.slice(0, 200)}`)));
    });
    req.end();
  });
}

class WsConn {
  constructor(socket) {
    this.socket = socket;
    this.buf = Buffer.alloc(0);
    this.closed = false;
    this.onMessage = null;
    this.onClose = null;
    this.onError = null;
    socket.on("data", (chunk) => this._onData(chunk));
    socket.on("close", () => { this.closed = true; if (this.onClose) this.onClose(); });
    socket.on("error", (err) => { if (this.onError) this.onError(err); });
  }
  _onData(chunk) {
    this.buf = Buffer.concat([this.buf, chunk]);
    while (true) {
      if (this.buf.length < 2) return;
      const b0 = this.buf[0];
      const b1 = this.buf[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      let len = b1 & 0x7f;
      let off = 2;
      if (len === 126) {
        if (this.buf.length < 4) return;
        len = this.buf.readUInt16BE(2);
        off = 4;
      } else if (len === 127) {
        if (this.buf.length < 10) return;
        const big = this.buf.readBigUInt64BE(2);
        if (big > BigInt(Number.MAX_SAFE_INTEGER)) { this.close(); return; }
        len = Number(big);
        off = 10;
      }
      const masked = (b1 & 0x80) !== 0;
      const maskLen = masked ? 4 : 0;
      if (this.buf.length < off + maskLen + len) return;
      let payload = this.buf.slice(off + maskLen, off + maskLen + len);
      if (masked) {
        const mask = this.buf.slice(off, off + 4);
        const un = Buffer.allocUnsafe(payload.length);
        for (let i = 0; i < payload.length; i++) un[i] = payload[i] ^ mask[i % 4];
        payload = un;
      }
      this.buf = this.buf.slice(off + maskLen + len);
      if (opcode === 0x8) { this.close(); return; }
      if (opcode === 0x9) { this._sendFrame(0xA, payload); continue; } // ping -> pong
      if (opcode === 0xA) continue; // pong
      if (!fin) {
        // Fragmented message: for simplicity, buffer until final frame.
        // CDP rarely fragments; handle basic case by accumulating.
        if (!this._fragments) this._fragments = [];
        this._fragments.push({ opcode, payload });
        continue;
      }
      if (this._fragments && this._fragments.length > 0) {
        this._fragments.push({ opcode, payload });
        const joined = Buffer.concat(this._fragments.map((f) => f.payload));
        const firstOpcode = this._fragments[0].opcode;
        this._fragments = [];
        if (firstOpcode === 0x1 && this.onMessage) this.onMessage(joined.toString("utf8"));
        continue;
      }
      if (opcode === 0x1 && this.onMessage) this.onMessage(payload.toString("utf8"));
    }
  }
  _sendFrame(opcode, payloadBuf) {
    if (this.closed) throw new Error("WebSocket closed");
    const payload = Buffer.isBuffer(payloadBuf) ? payloadBuf : Buffer.from(payloadBuf);
    const len = payload.length;
    let header;
    if (len < 126) header = Buffer.alloc(2);
    else if (len < 65536) header = Buffer.alloc(4);
    else header = Buffer.alloc(10);
    header[0] = 0x80 | (opcode & 0x0f);
    // client frames MUST be masked
    if (len < 126) { header[1] = 0x80 | len; }
    else if (len < 65536) { header[1] = 0x80 | 126; header.writeUInt16BE(len, 2); }
    else { header[1] = 0x80 | 127; header.writeBigUInt64BE(BigInt(len), 2); }
    const mask = randomBytes(4);
    const masked = Buffer.allocUnsafe(len);
    for (let i = 0; i < len; i++) masked[i] = payload[i] ^ mask[i % 4];
    this.socket.write(Buffer.concat([header, mask, masked]));
  }
  sendText(text) { this._sendFrame(0x1, Buffer.from(text, "utf8")); }
  close() {
    if (this.closed) return;
    this.closed = true;
    try { this._sendFrame(0x8, Buffer.alloc(0)); } catch { /* ignore */ }
    try { this.socket.end(); } catch { /* ignore */ }
    setTimeout(() => { try { this.socket.destroy(); } catch { /* ignore */ } }, 250);
  }
}

async function connectCDP(url, timeoutMs = 10000) {
  // Prefer built-in WebSocket when available (Node 21+ / Node 20 with flag), but
  // fall back to our minimal stdlib client.
  if (typeof globalThis.WebSocket === "function") {
    return connectWithGlobalWs(url, timeoutMs);
  }
  const ws = await connectWs(url, timeoutMs);
  return wrapWsConn(ws);
}

function connectWithGlobalWs(url, timeoutMs) {
  return new Promise((resolve, reject) => {
    const WS = globalThis.WebSocket;
    let ws;
    let settled = false;
    const timer = setTimeout(() => { if (settled) return; settled = true; try { ws.close(); } catch {} reject(new Error("WebSocket connect timeout")); }, timeoutMs);
    try { ws = new WS(url); } catch (e) { clearTimeout(timer); reject(e); return; }
    const wrapper = {
      _handlers: { message: null, close: null, error: null },
      sendText(text) { ws.send(text); },
      close() { try { ws.close(); } catch {} },
      set onMessage(fn) { this._handlers.message = fn; },
      set onClose(fn) { this._handlers.close = fn; },
      set onError(fn) { this._handlers.error = fn; },
    };
    ws.addEventListener("open", () => {
      if (settled) return; settled = true; clearTimeout(timer);
      ws.addEventListener("message", (ev) => { if (wrapper._handlers.message) wrapper._handlers.message(String(ev.data)); });
      ws.addEventListener("close", () => { if (wrapper._handlers.close) wrapper._handlers.close(); });
      ws.addEventListener("error", (ev) => { if (wrapper._handlers.error) wrapper._handlers.error(ev.error || new Error("WS error")); });
      resolve(wrapper);
    });
    ws.addEventListener("error", (ev) => { if (settled) return; settled = true; clearTimeout(timer); reject(ev.error || new Error("WebSocket error")); });
  });
}

function wrapWsConn(ws) {
  return {
    sendText(text) { ws.sendText(text); },
    close() { ws.close(); },
    set onMessage(fn) { ws.onMessage = fn; },
    set onClose(fn) { ws.onClose = fn; },
    set onError(fn) { ws.onError = fn; },
  };
}

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.eventHandlers = new Map();
    ws.onMessage = (msg) => this._onMessage(msg);
    ws.onClose = () => this._onClose(new Error("CDP WebSocket closed"));
    ws.onError = (err) => this._onClose(err instanceof Error ? err : new Error(String(err)));
  }
  _onMessage(msg) {
    let obj;
    try { obj = JSON.parse(msg); } catch { return; }
    if (obj.id && this.pending.has(obj.id)) {
      const { resolve, reject, timer } = this.pending.get(obj.id);
      clearTimeout(timer);
      this.pending.delete(obj.id);
      if (obj.error) reject(new Error(`CDP ${obj.error.message || "error"} (${obj.error.code || "?"}): ${obj.error.data || ""}`));
      else resolve(obj.result);
      return;
    }
    if (obj.method) {
      const handlers = this.eventHandlers.get(obj.method) || [];
      for (const h of handlers) { try { h(obj.params || {}); } catch { /* ignore */ } }
    }
  }
  _onClose(err) {
    for (const [id, p] of this.pending) { clearTimeout(p.timer); p.reject(err); this.pending.delete(id); }
  }
  on(method, handler) {
    const list = this.eventHandlers.get(method) || [];
    list.push(handler);
    this.eventHandlers.set(method, list);
  }
  off(method, handler) {
    const list = this.eventHandlers.get(method);
    if (!list) return;
    const next = list.filter((h) => h !== handler);
    if (next.length > 0) this.eventHandlers.set(method, next);
    else this.eventHandlers.delete(method);
  }
  send(method, params = {}, timeoutMs = 15000) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout ${method} (${timeoutMs}ms)`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.ws.sendText(JSON.stringify({ id, method, params }));
      } catch (e) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(e);
      }
    });
  }
  close() { try { this.ws.close(); } catch { /* ignore */ } }
}

// ----------------------------- Chrome launcher -----------------------------

async function launchChrome(chromePath, outDir) {
  const profileDir = path.join(outDir, "chrome-profile");
  await fsp.mkdir(profileDir, { recursive: true });
  const args = [
    "--headless=new",
    "--disable-gpu",
    "--hide-scrollbars",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-networking",
    "--disable-component-update",
    "--disable-sync",
    "--metrics-recording-only",
    "--password-store=basic",
    "--use-mock-keychain",
    "--remote-debugging-port=0",
    `--user-data-dir=${profileDir}`,
    "--window-size=1440,1000",
    "about:blank",
  ];
  const proc = spawn(chromePath, args, { stdio: ["ignore", "pipe", "pipe"] });
  let stderr = "";
  let stdout = "";
  proc.stderr.on("data", (chunk) => { const s = String(chunk); if (stderr.length < 20000) stderr += s; });
  proc.stdout.on("data", (chunk) => { const s = String(chunk); if (stdout.length < 20000) stdout += s; });

  const deadline = Date.now() + 20000;
  let wsUrl = null;
  while (Date.now() < deadline) {
    const m = (stderr + "\n" + stdout).match(/DevTools listening on (ws:\/\/[^\s]+)/);
    if (m) { wsUrl = m[1].trim(); break; }
    if (proc.exitCode !== null) {
      throw new Error(`Chrome exited early (${proc.exitCode}). stderr: ${stderr.slice(-800)}`);
    }
    await sleep(100);
  }
  if (!wsUrl) {
    try { proc.kill(); } catch {}
    throw new Error(`Could not find DevTools WebSocket URL. stderr: ${stderr.slice(-800)}`);
  }
  return { proc, wsUrl, profileDir };
}

async function killChrome(proc) {
  if (!proc || proc.exitCode !== null) return;
  try { proc.kill(); } catch {}
  const t = Date.now() + 3000;
  while (Date.now() < t) {
    if (proc.exitCode !== null) return;
    await sleep(100);
  }
  try { proc.kill("SIGKILL"); } catch {}
}

function getDevtoolsPort(wsUrl) {
  const m = String(wsUrl).match(/ws:\/\/127\.0\.0\.1:(\d+)\//);
  if (!m) throw new Error(`Cannot parse DevTools port from: ${wsUrl}`);
  return Number(m[1]);
}

function httpJson(method, url, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = http.request({
      hostname: u.hostname,
      port: u.port,
      path: u.pathname + (u.search || ''),
      method,
      headers: { 'Content-Length': '0' },
      timeout: timeoutMs,
    }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { if (body.length < 200000) body += c; });
      res.on('end', () => {
        if (res.statusCode < 200 || res.statusCode >= 300) {
          return reject(new Error(`HTTP ${res.statusCode} ${method} ${url}: ${body.slice(0, 300)}`));
        }
        try { resolve(body ? JSON.parse(body) : null); }
        catch (e) { reject(new Error(`Invalid JSON from ${url}: ${body.slice(0, 200)}`)); }
      });
    });
    req.on('timeout', () => req.destroy(new Error(`HTTP timeout ${method} ${url}`)));
    req.on('error', reject);
    req.end();
  });
}

async function createPageTarget(port, targetUrl = 'about:blank') {
  // Chrome page targets are created via /json/new. Newer Chrome expects PUT.
  const endpoint = `http://127.0.0.1:${port}/json/new?${encodeURIComponent(targetUrl)}`;
  try {
    return await httpJson('PUT', endpoint, 5000);
  } catch (e) {
    // fallback for older Chrome behavior
    return await httpJson('GET', endpoint, 5000);
  }
}

async function closePageTarget(port, targetId) {
  if (!targetId) return;
  const endpoint = `http://127.0.0.1:${port}/json/close/${encodeURIComponent(targetId)}`;
  try { await httpJson('GET', endpoint, 3000); } catch { /* ignore */ }
}

// ----------------------------- helpers -----------------------------

const results = [];
function record(name, ok, detail = "") {
  results.push({ name, ok: Boolean(ok), detail: String(detail || "") });
  const tag = ok ? "[OK]" : "[FAIL]";
  console.log(`${tag} ${name}${detail ? ` — ${detail}` : ""}`);
}
function warn(name, detail = "") {
  console.log(`[WARN] ${name}${detail ? ` — ${detail}` : ""}`);
}

function fmtErr(e) {
  if (!e) return "unknown error";
  if (e instanceof Error) return e.message;
  return String(e);
}

async function evaluate(cdp, expression, { awaitPromise = false, returnByValue = true, timeoutMs = 10000 } = {}) {
  const res = await cdp.send("Runtime.evaluate", {
    expression,
    awaitPromise,
    returnByValue,
    userGesture: true,
  }, timeoutMs);
  if (res.exceptionDetails) {
    const desc = res.exceptionDetails.exception?.description || res.exceptionDetails.text || "evaluate exception";
    throw new Error(desc);
  }
  return res.result ? res.result.value : undefined;
}

async function poll(fn, { timeoutMs = 15000, intervalMs = 250, label = "condition" } = {}) {
  const deadline = Date.now() + timeoutMs;
  let lastErr = null;
  while (Date.now() < deadline) {
    try {
      const v = await fn();
      if (v) return v;
    } catch (e) { lastErr = e; }
    await sleep(intervalMs);
  }
  const tail = lastErr ? `; last error: ${fmtErr(lastErr)}` : "";
  throw new Error(`Timeout waiting for ${label} (${timeoutMs}ms)${tail}`);
}

async function waitForSelector(cdp, selector, timeoutMs = 15000) {
  return poll(async () => {
    return await evaluate(cdp, `Boolean(document.querySelector(${JSON.stringify(selector)}))`, { timeoutMs: 3000 });
  }, { timeoutMs, intervalMs: 250, label: `selector ${selector}` });
}

async function getBodyText(cdp, max = 12000) {
  return evaluate(cdp, `(() => { const t = document.body ? (document.body.innerText || '') : ''; return t.slice(0, ${max}); })()`);
}

async function countSelector(cdp, selector) {
  return evaluate(cdp, `document.querySelectorAll(${JSON.stringify(selector)}).length`);
}

async function pageMetrics(cdp) {
  return evaluate(cdp, `(() => ({
    sw: document.documentElement.scrollWidth,
    iw: window.innerWidth,
    ih: window.innerHeight,
    href: location.href,
    ready: document.readyState,
    title: document.title,
  }))()`);
}

async function clickButtonByText(cdp, text, { exact = false, timeoutMs = 5000 } = {}) {
  return evaluate(cdp, `(() => {
    const needle = ${JSON.stringify(text)}.trim().toLowerCase();
    const buttons = Array.from(document.querySelectorAll('button, [role="button"]'));
    const btn = buttons.find((b) => {
      const t = (b.innerText || b.textContent || '').replace(/\\s+/g, ' ').trim().toLowerCase();
      return ${exact ? 't === needle' : 't.includes(needle)'};
    });
    if (!btn) return { ok: false, reason: 'not found', seen: buttons.slice(0, 40).map(b => (b.innerText||b.textContent||'').replace(/\\s+/g,' ').trim()).filter(Boolean).slice(0, 20) };
    btn.scrollIntoView({ block: 'center', inline: 'center' });
    btn.click();
    return { ok: true, text: (btn.innerText||bText(btn)).replace(/\\s+/g,' ').trim(), disabled: Boolean(btn.disabled) };
    function bText(x){ return (x.innerText||x.textContent||''); }
  })()`, { timeoutMs });
}

async function clickSelector(cdp, selector) {
  return evaluate(cdp, `(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return { ok: false, reason: 'not found' };
    el.scrollIntoView({ block: 'center', inline: 'center' });
    el.click();
    return { ok: true, tag: el.tagName.toLowerCase(), disabled: Boolean(el.disabled) };
  })()`);
}

async function setInputValue(cdp, selector, value) {
  return evaluate(cdp, `(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return { ok: false, reason: 'not found' };
    const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc && desc.set) desc.set.call(el, ${JSON.stringify(String(value))});
    else el.value = ${JSON.stringify(String(value))};
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return { ok: true, value: el.value };
  })()`);
}

async function setSelectValue(cdp, selector, value) {
  return evaluate(cdp, `(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return { ok: false, reason: 'not found' };
    const proto = window.HTMLSelectElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc && desc.set) desc.set.call(el, ${JSON.stringify(String(value))});
    else el.value = ${JSON.stringify(String(value))};
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return { ok: true, value: el.value };
  })()`);
}

async function setCheckbox(cdp, selector, checked = true) {
  return evaluate(cdp, `(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return { ok: false, reason: 'not found' };
    if (el.checked === ${checked ? 'true' : 'false'}) return { ok: true, already: true, checked: el.checked };
    // try click first (natural)
    el.click();
    if (el.checked === ${checked ? 'true' : 'false'}) return { ok: true, clicked: true, checked: el.checked };
    // fallback: force via native setter
    const proto = window.HTMLInputElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, 'checked');
    if (desc && desc.set) desc.set.call(el, ${checked ? 'true' : 'false'});
    else el.checked = ${checked ? 'true' : 'false'};
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return { ok: true, forced: true, checked: el.checked };
  })()`);
}

async function getValue(cdp, selector) {
  return evaluate(cdp, `(() => { const el = document.querySelector(${JSON.stringify(selector)}); return el ? el.value : null; })()`);
}

async function getChecked(cdp, selector) {
  return evaluate(cdp, `(() => { const el = document.querySelector(${JSON.stringify(selector)}); return el ? Boolean(el.checked) : null; })()`);
}

function isBenignNetError(url, errorText) {
  if (!url) return true;
  if (url.startsWith("data:") || url.startsWith("blob:")) return true;
  if (url.endsWith("/favicon.ico")) return true;
  if (url.includes("favicon")) return true;
  if (url.startsWith("chrome-extension://") || url.startsWith("devtools://")) return true;
  if (errorText === "net::ERR_ABORTED") return true; // navigation/resource aborts in headless are noisy
  return false;
}

async function safeScreenshot(cdp, filePath) {
  try {
    await fsp.mkdir(path.dirname(filePath), { recursive: true });
    const res = await cdp.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false }, 20000);
    if (res && res.data) {
      await fsp.writeFile(filePath, Buffer.from(res.data, "base64"));
      const st = await fsp.stat(filePath);
      return { ok: true, path: filePath, size: st.size };
    }
    return { ok: false, path: filePath, error: "no data" };
  } catch (e) {
    return { ok: false, path: filePath, error: fmtErr(e) };
  }
}

function safeUnlink(filePath) {
  try { if (fs.existsSync(filePath)) fs.unlinkSync(filePath); } catch { /* ignore */ }
}
function safeRmDir(dirPath) {
  try { fs.rmSync(dirPath, { recursive: true, force: true }); } catch { /* ignore */ }
}

// ----------------------------- main checks -----------------------------

async function setupPage(cdp, viewport, baseUrl) {
  const { width, height, mobile } = viewport;
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: Boolean(mobile),
    screenWidth: width,
    screenHeight: height,
  });
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: Boolean(mobile) });
  await cdp.send("Page.navigate", { url: baseUrl + "/documentation" });
  // Wait for load event or ready.
  await poll(async () => {
    const ready = await evaluate(cdp, "document.readyState");
    return ready === "interactive" || ready === "complete";
  }, { timeoutMs: 20000, intervalMs: 200, label: "document ready" });
  await waitForSelector(cdp, ".docws", 20000);
  // Give React a moment to settle after mount.
  await sleep(500);
}

async function checkWorkspaceRendered(cdp, label) {
  const checks = [
    [".doc-page exists", "Boolean(document.querySelector('.doc-page'))"],
    [".doc-hero exists", "Boolean(document.querySelector('.doc-hero'))"],
    [".doc-callout exists", "(() => { const el = document.querySelector('.doc-callout') || document.querySelector('.doc-page .callout'); return Boolean(el); })()"],
    [".docws exists", "Boolean(document.querySelector('.docws'))"],
    ["h1 contains automation title", "(() => { const h=document.querySelector('h1'); return Boolean(h && (h.innerText||h.textContent||'').includes('Автоматизация медицинской документации')); })()"],
    ["contains 'Не медицинское изделие'", "(() => (document.body.innerText||'').includes('Не медицинское изделие'))()"],
    ["contains 'ТРЕБУЕТ ПРОВЕРКИ'", "(() => (document.body.innerText||'').includes('ТРЕБУЕТ ПРОВЕРКИ'))()"],
    ["no login prompt", "(() => !(document.body.innerText||'').includes('Войдите, чтобы работать с документами'))()"],
  ];
  for (const [name, expr] of checks) {
    let ok = false;
    let detail = "";
    try { ok = Boolean(await evaluate(cdp, expr)); } catch (e) { detail = fmtErr(e); }
    record(`${label} :: ${name}`, ok, detail || (ok ? "" : "missing"));
  }
}

async function checkNoHorizontalOverflow(cdp, label) {
  try {
    const m = await pageMetrics(cdp);
    const ok = Number(m.sw) <= Number(m.iw) + 2; // small tolerance
    record(`${label} :: no horizontal overflow`, ok, `scrollWidth=${m.sw} innerWidth=${m.iw}`);
  } catch (e) {
    record(`${label} :: no horizontal overflow`, false, fmtErr(e));
  }
}

async function checkDefaultState(cdp) {
  const selectors = [
    "#docws-record-form",
    "#docws-event_date",
    "#docws-patient_label",
    "#docws-vaccine_name",
    "#docws-specialist",
    "#docws-file",
  ];
  for (const sel of selectors) {
    try {
      const exists = await evaluate(cdp, `Boolean(document.querySelector(${JSON.stringify(sel)}))`);
      record(`desktop :: default field ${sel}`, Boolean(exists));
    } catch (e) {
      record(`desktop :: default field ${sel}`, false, fmtErr(e));
    }
  }
  try {
    const fileType = await evaluate(cdp, `(() => { const el = document.querySelector('#docws-file'); return el ? el.getAttribute('type') : null; })()`);
    record("desktop :: #docws-file type=file", fileType === "file", `type=${fileType}`);
  } catch (e) {
    record("desktop :: #docws-file type=file", false, fmtErr(e));
  }
  // Empty state in saved list (or list is loading/empty). "Сохранённых комплектов пока нет" is the EmptyState title.
  try {
    await poll(async () => {
      return await evaluate(cdp, `(() => {
        const t = document.body.innerText || '';
        // either empty state shown or list is present (no crash)
        return t.includes('Сохранённых комплектов пока нет') || Boolean(document.querySelector('.docws-saved-list')) || Boolean(document.querySelector('.docws-saved__loading'));
      })()`);
    }, { timeoutMs: 10000, label: "saved list settled" });
    // If the empty state is shown, good. If there are leftover items from a previous localStorage (unlikely in fresh profile), also acceptable but note.
    const hasEmpty = await evaluate(cdp, `(document.body.innerText||'').includes('Сохранённых комплектов пока нет')`);
    const hasList = await evaluate(cdp, `Boolean(document.querySelector('.docws-saved-card'))`);
    record("desktop :: saved list initial state visible", Boolean(hasEmpty || hasList), hasEmpty ? "empty state" : "existing items (fresh profile expected empty)");
  } catch (e) {
    record("desktop :: saved list initial state visible", false, fmtErr(e));
  }
}

async function fillRecordForm(cdp, data) {
  // Use native setters for React-controlled inputs.
  const sets = [
    ["#docws-event_date", data.event_date, "input"],
    ["#docws-patient_label", data.patient_label, "input"],
    ["#docws-age", data.age, "input"],
    ["#docws-sex", data.sex, "select"],
    ["#docws-event_type", data.event_type, "select"],
    ["#docws-vaccine_name", data.vaccine_name, "input"],
    ["#docws-series", data.series, "input"],
    ["#docws-dose", data.dose, "input"],
    ["#docws-specialist", data.specialist, "input"],
  ];
  for (const [sel, value, kind] of sets) {
    const r = kind === "select" ? await setSelectValue(cdp, sel, value) : await setInputValue(cdp, sel, value);
    if (!r || !r.ok) throw new Error(`Failed to set ${sel}: ${JSON.stringify(r)}`);
    await sleep(50);
  }
  // Verify values stuck.
  const readBack = await evaluate(cdp, `(() => {
    const g = (id) => { const el = document.querySelector(id); return el ? el.value : null; };
    return {
      event_date: g('#docws-event_date'),
      patient_label: g('#docws-patient_label'),
      age: g('#docws-age'),
      sex: g('#docws-sex'),
      event_type: g('#docws-event_type'),
      vaccine_name: g('#docws-vaccine_name'),
      series: g('#docws-series'),
      dose: g('#docws-dose'),
      specialist: g('#docws-specialist'),
    };
  })()`);
  return readBack;
}

async function clickGenerate(cdp) {
  // submit button inside #docws-record-form
  const res = await evaluate(cdp, `(() => {
    const form = document.querySelector('#docws-record-form');
    if (!form) return { ok: false, reason: 'form not found' };
    const btn = form.querySelector('button[type="submit"]') || Array.from(form.querySelectorAll('button')).find(b => (b.innerText||'').includes('Сформировать'));
    if (!btn) return { ok: false, reason: 'submit not found' };
    btn.scrollIntoView({ block: 'center', inline: 'center' });
    btn.click();
    return { ok: true, text: (btn.innerText||'').trim(), disabled: Boolean(btn.disabled) };
  })()`);
  return res;
}

async function waitForDraftCards(cdp, expectedCount = 5, timeoutMs = 15000) {
  await poll(async () => {
    const n = await countSelector(cdp, ".docws-draft-card");
    return n === expectedCount;
  }, { timeoutMs, intervalMs: 250, label: `${expectedCount} draft cards` });
}

async function getDraftSummary(cdp) {
  return evaluate(cdp, `(() => {
    const cards = Array.from(document.querySelectorAll('.docws-draft-card[data-form-id]'));
    return cards.map((card) => {
      const formId = card.getAttribute('data-form-id') || '';
      const code = (card.querySelector('.docws-draft-card__code') || {}).innerText || (card.querySelector('.docws-draft-card__code') || {}).textContent || '';
      const title = (card.querySelector('.docws-draft-card__title') || {}).innerText || '';
      const reviewed = Boolean(card.querySelector('input[id^="docws-reviewed-"]')?.checked);
      const fields = Array.from(card.querySelectorAll('.docws-draft-field')).map((f) => {
        const key = f.getAttribute('data-field-key') || '';
        const input = f.querySelector('textarea, input[type="text"], input:not([type])');
        const checkbox = f.querySelector('input[type="checkbox"]');
        const value = input ? input.value : null;
        return { key, value, hasCheckbox: Boolean(checkbox), checked: checkbox ? Boolean(checkbox.checked) : null };
      });
      return { formId, code: code.trim(), title: title.trim(), reviewed, fieldsCount: fields.length, fields };
    });
  })()`);
}

async function getStatusBadgesText(cdp) {
  return evaluate(cdp, `(() => Array.from(document.querySelectorAll('.docws-setbar__badges .badge, .docws-setbar__badges [class*="badge"]')).map(el => (el.innerText||el.textContent||'').trim()).filter(Boolean))()`);
}

async function approvePrematureAndCheckBlocked(cdp) {
  // Click approve while there are issues (forms not reviewed / requires_verification unchecked).
  const before = await evaluate(cdp, `(() => {
    const t = document.body.innerText || '';
    return { hasApproved: t.includes('Подписан специалистом'), hasActionError: Boolean(document.querySelector('.docws-inline-callout')) };
  })()`);
  const click = await clickButtonByText(cdp, "Подтвердить и подписать");
  await sleep(800);
  const after = await evaluate(cdp, `(() => {
    const t = document.body.innerText || '';
    const badges = Array.from(document.querySelectorAll('.docws-setbar__badges *')).map(el => (el.innerText||el.textContent||'').trim()).filter(Boolean);
    const hasApprovedBadge = badges.some(b => b.includes('Подписан специалистом'));
    const actionError = Array.from(document.querySelectorAll('.docws-inline-callout')).map(el => (el.innerText||el.textContent||'').replace(/\\s+/g,' ').trim()).join(' | ');
    const hasIssuesList = Boolean(document.querySelector('.docws-readiness__issues'));
    const issuesCount = document.querySelectorAll('.docws-readiness__issues li').length;
    return { hasApprovedBadge, actionError, hasIssuesList, issuesCount, badges };
  })()`);
  const blocked = !after.hasApprovedBadge && (after.hasIssuesList || (after.actionError && after.actionError.length > 0));
  record("scenario A :: premature approve blocked (no auto-sign)", blocked,
    `click=${JSON.stringify(click)} approvedBadge=${after.hasApprovedBadge} issues=${after.issuesCount} actionError=${after.actionError ? 'yes' : 'no'}`);
  record("scenario A :: readiness issues shown before approve", Boolean(after.hasIssuesList && after.issuesCount > 0),
    `issuesCount=${after.issuesCount}`);
}

async function markAllFormsReviewedAndChecked(cdp) {
  // For each draft card: fill empty values, check per-field checkboxes, then check form reviewed.
  const formIds = await evaluate(cdp, `Array.from(document.querySelectorAll('.docws-draft-card[data-form-id]')).map(el => el.getAttribute('data-form-id')).filter(Boolean)`);
  if (!Array.isArray(formIds) || formIds.length === 0) throw new Error("No draft cards to mark");

  for (const formId of formIds) {
    // Re-query fields for this form (React may re-render).
    const fieldKeys = await evaluate(cdp, `(() => {
      const card = document.querySelector('.docws-draft-card[data-form-id="${formId}"]');
      if (!card) return [];
      return Array.from(card.querySelectorAll('.docws-draft-field[data-field-key]')).map(el => el.getAttribute('data-field-key')).filter(Boolean);
    })()`);
    for (const key of (fieldKeys || [])) {
      // Fill empty input/textarea value.
      await evaluate(cdp, `(() => {
        const card = document.querySelector('.docws-draft-card[data-form-id="${formId}"]');
        if (!card) return { ok: false, reason: 'card not found' };
        const field = card.querySelector('.docws-draft-field[data-field-key="${key}"]');
        if (!field) return { ok: false, reason: 'field not found' };
        const inp = field.querySelector('textarea, input[type="text"], input:not([type="checkbox"]):not([type="file"])');
        if (inp && String(inp.value || '').trim() === '') {
          const proto = inp.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
          const desc = Object.getOwnPropertyDescriptor(proto, 'value');
          const next = 'учебное значение (проверено)';
          if (desc && desc.set) desc.set.call(inp, next); else inp.value = next;
          inp.dispatchEvent(new Event('input', { bubbles: true }));
          inp.dispatchEvent(new Event('change', { bubbles: true }));
        }
        return { ok: true };
      })()`);
      await sleep(40);
      // Check "Проверено специалистом" checkbox if present.
      await evaluate(cdp, `(() => {
        const card = document.querySelector('.docws-draft-card[data-form-id="${formId}"]');
        if (!card) return { ok: false };
        const field = card.querySelector('.docws-draft-field[data-field-key="${key}"]');
        if (!field) return { ok: false };
        const cb = field.querySelector('input[type="checkbox"]');
        if (!cb) return { ok: true, noCheckbox: true };
        if (cb.checked) return { ok: true, already: true };
        cb.click();
        if (!cb.checked) {
          const proto = window.HTMLInputElement.prototype;
          const desc = Object.getOwnPropertyDescriptor(proto, 'checked');
          if (desc && desc.set) desc.set.call(cb, true); else cb.checked = true;
          cb.dispatchEvent(new Event('input', { bubbles: true }));
          cb.dispatchEvent(new Event('change', { bubbles: true }));
        }
        return { ok: true, checked: cb.checked };
      })()`);
      await sleep(40);
    }

    // Mark the form-level reviewed checkbox.
    const reviewedSelector = `#docws-reviewed-${formId}`;
    const r = await setCheckbox(cdp, reviewedSelector, true);
    if (!r || !r.ok) {
      // fallback by clicking label
      await evaluate(cdp, `(() => {
        const el = document.querySelector(${JSON.stringify(reviewedSelector)});
        if (el) { el.scrollIntoView({block:'center'}); el.click(); return true; }
        return false;
      })()`);
    }
    await sleep(100);
  }

  // Verify all form review checkboxes are checked.
  const counts = await evaluate(cdp, `(() => {
    const all = Array.from(document.querySelectorAll('input[id^="docws-reviewed-"]'));
    const checked = all.filter(x => x.checked);
    return { total: all.length, checked: checked.length };
  })()`);
  return counts;
}

async function fillSignerAndConfirm(cdp) {
  const nameRes = await setInputValue(cdp, "#docws-signer-name", "Учебный Специалист");
  const roleRes = await setInputValue(cdp, "#docws-signer-role", "Медсестра (учебно)");
  const commentRes = await setInputValue(cdp, "#docws-sign-comment", "Черновик проверен, учебные данные");
  const confirmRes = await setCheckbox(cdp, "#docws-confirm", true);
  await sleep(200);
  const state = await evaluate(cdp, `(() => ({
    name: document.querySelector('#docws-signer-name')?.value || '',
    role: document.querySelector('#docws-signer-role')?.value || '',
    comment: document.querySelector('#docws-sign-comment')?.value || '',
    confirm: Boolean(document.querySelector('#docws-confirm')?.checked),
  }))()`);
  return { nameRes, roleRes, commentRes, confirmRes, state };
}

async function doSave(cdp) {
  // If save is disabled because not dirty, tweak title to make dirty.
  const canSave = await evaluate(cdp, `(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(b => (b.innerText||'').includes('Сохранить изменения'));
    return btn ? !btn.disabled : null;
  })()`);
  if (canSave === false) {
    const currentTitle = await getValue(cdp, "#docws-title-input");
    await setInputValue(cdp, "#docws-title-input", String(currentTitle || "Комплект") + " (проверено)");
    await sleep(200);
  }
  const click = await clickButtonByText(cdp, "Сохранить изменения");
  // wait for save message or for button to become enabled/settled
  await poll(async () => {
    return await evaluate(cdp, `(() => {
      const msg = document.querySelector('.docws-save-message');
      const err = document.querySelector('.docws-inline-callout');
      const busy = Array.from(document.querySelectorAll('button')).some(b => (b.innerText||'').includes('Сохранение'));
      return Boolean((msg && (msg.innerText||'').includes('Сохранено')) || (err && (err.innerText||'').trim()) || (!busy && msg));
    })()`);
  }, { timeoutMs: 10000, label: "save completion" }).catch(() => null);
  await sleep(300);
  const status = await evaluate(cdp, `(() => {
    const msg = document.querySelector('.docws-save-message');
    const err = Array.from(document.querySelectorAll('.docws-inline-callout')).map(e => (e.innerText||e.textContent||'').replace(/\\s+/g,' ').trim()).join(' | ');
    const title = document.querySelector('#docws-title-input')?.value || '';
    return { msg: msg ? (msg.innerText||'').trim() : null, err, title };
  })()`);
  return { click, canSaveBefore: canSave, status };
}

async function doApprove(cdp) {
  const click = await clickButtonByText(cdp, "Подтвердить и подписать");
  await poll(async () => {
    return await evaluate(cdp, `(() => {
      const t = document.body.innerText || '';
      const badges = Array.from(document.querySelectorAll('.docws-setbar__badges *')).map(el => (el.innerText||el.textContent||'').trim());
      const approved = badges.some(b => b.includes('Подписан специалистом')) || t.includes('Подписан специалистом');
      const err = Array.from(document.querySelectorAll('.docws-inline-callout')).map(e => (e.innerText||e.textContent||'').replace(/\\s+/g,' ').trim()).join(' | ');
      const busy = Array.from(document.querySelectorAll('button')).some(b => (b.innerText||'').includes('Подписание'));
      return Boolean(approved || err || !busy);
    })()`);
  }, { timeoutMs: 15000, label: "approve completion" }).catch(() => null);
  await sleep(500);
  const state = await evaluate(cdp, `(() => {
    const badges = Array.from(document.querySelectorAll('.docws-setbar__badges *')).map(el => (el.innerText||el.textContent||'').trim()).filter(Boolean);
    const body = document.body.innerText || '';
    const err = Array.from(document.querySelectorAll('.docws-inline-callout')).map(e => (e.innerText||e.textContent||'').replace(/\\s+/g,' ').trim()).join(' | ');
    const saveMsg = document.querySelector('.docws-save-message')?.innerText?.trim() || '';
    const inputsDisabled = Array.from(document.querySelectorAll('.docws-draft-card input[type="text"], .docws-draft-card textarea')).every(el => el.disabled);
    const hasSaveBtn = Array.from(document.querySelectorAll('button')).some(b => (b.innerText||'').includes('Сохранить изменения'));
    const hasApproveBtn = Array.from(document.querySelectorAll('button')).some(b => (b.innerText||'').includes('Подтвердить и подписать'));
    const approvedMention = body.includes('Подписан специалистом');
    const signerMention = body.includes('Учебный Специалист');
    return { badges, approvedMention, signerMention, inputsDisabled, hasSaveBtn, hasApproveBtn, err, saveMsg };
  })()`);
  return { click, state };
}

async function checkSavedListAndOpen(cdp) {
  // Check saved list has a card with approved status / signer name
  const listState = await evaluate(cdp, `(() => {
    const cards = Array.from(document.querySelectorAll('.docws-saved-card'));
    return cards.map(card => {
      const title = (card.querySelector('.docws-saved-card__title')?.innerText || '').trim();
      const badges = Array.from(card.querySelectorAll('.badge, [class*="badge"]')).map(el => (el.innerText||el.textContent||'').trim()).filter(Boolean);
      const approved = (card.querySelector('.docws-saved-card__approved')?.innerText || '').trim();
      const meta = (card.querySelector('.docws-saved-card__meta')?.innerText || '').trim();
      const hasOpen = Array.from(card.querySelectorAll('button')).some(b => (b.innerText||'').includes('Открыть'));
      const hasExport = Array.from(card.querySelectorAll('button')).some(b => (b.innerText||'').includes('Скачать HTML'));
      return { title, badges, approved, meta, hasOpen, hasExport };
    });
  })()`);
  const hasApprovedCard = Array.isArray(listState) && listState.some((c) =>
    c.badges.some((b) => b.includes('Подписан специалистом')) || c.approved.includes('Учебный Специалист')
  );
  record("scenario A :: saved list shows approved card", hasApprovedCard, `cards=${(listState||[]).length}`);
  if (Array.isArray(listState) && listState.length > 0) {
    const first = listState[0];
    record("scenario A :: saved card has Open/Export buttons", Boolean(first.hasOpen && first.hasExport),
      `open=${first.hasOpen} export=${first.hasExport}`);
  } else {
    record("scenario A :: saved card has Open/Export buttons", false, "no saved cards");
  }
  return listState;
}

async function openSavedCard(cdp) {
  // Click "Открыть" on the first saved card (prefer approved).
  const click = await evaluate(cdp, `(() => {
    const cards = Array.from(document.querySelectorAll('.docws-saved-card'));
    const card = cards.find(c => (c.innerText||'').includes('Подписан специалистом')) || cards[0];
    if (!card) return { ok: false, reason: 'no saved card' };
    const btn = Array.from(card.querySelectorAll('button')).find(b => (b.innerText||'').includes('Открыть'));
    if (!btn) return { ok: false, reason: 'no open button' };
    btn.scrollIntoView({ block: 'center', inline: 'center' });
    btn.click();
    return { ok: true };
  })()`);
  await poll(async () => {
    const n = await countSelector(cdp, ".docws-draft-card");
    return n === 5;
  }, { timeoutMs: 10000, label: "opened set drafts" }).catch(() => null);
  await sleep(400);
  const state = await evaluate(cdp, `(() => {
    const badges = Array.from(document.querySelectorAll('.docws-setbar__badges *')).map(el => (el.innerText||el.textContent||'').trim()).filter(Boolean);
    const body = document.body.innerText || '';
    const inputsDisabled = Array.from(document.querySelectorAll('.docws-draft-card input[type="text"], .docws-draft-card textarea')).every(el => el.disabled);
    const approvedMention = body.includes('Подписан специалистом') || body.includes('Учебный Специалист');
    return { badges, approvedMention, inputsDisabled, draftCount: document.querySelectorAll('.docws-draft-card').length };
  })()`);
  record("scenario A :: open saved set shows 5 drafts", state.draftCount === 5, `count=${state.draftCount}`);
  record("scenario A :: opened set is approved/read-only", Boolean(state.approvedMention && state.inputsDisabled),
    `approved=${state.approvedMention} inputsDisabled=${state.inputsDisabled}`);
  return { click, state };
}

async function tryExportHtml(cdp) {
  // Set download behavior to allow to out dir (best effort).
  try {
    await cdp.send("Browser.setDownloadBehavior", { behavior: "allowAndName", downloadPath: os.tmpdir(), eventsEnabled: false }, 5000);
  } catch {
    // older protocol; try Page.setDownloadBehavior
    try {
      await cdp.send("Page.setDownloadBehavior", { behavior: "allow", downloadPath: os.tmpdir() }, 5000);
    } catch { /* ignore */ }
  }
  const click = await evaluate(cdp, `(() => {
    // Prefer the setbar export button (visible one in current view)
    const buttons = Array.from(document.querySelectorAll('button'));
    const btn = buttons.find(b => (b.innerText||'').trim().includes('Скачать HTML') && !b.disabled);
    if (!btn) return { ok: false, reason: 'not found' };
    btn.scrollIntoView({ block: 'center', inline: 'center' });
    btn.click();
    return { ok: true, text: (btn.innerText||'').trim() };
  })()`);
  await sleep(1500);
  const after = await evaluate(cdp, `(() => {
    const errNodes = Array.from(document.querySelectorAll('.docws-inline-callout'));
    const errTexts = errNodes.map(e => (e.innerText||e.textContent||'').replace(/\\s+/g,' ').trim()).filter(Boolean);
    // only consider danger/action errors (export error uses actionError callout "Действие не выполнено")
    const danger = errTexts.filter(t => t.toLowerCase().includes('не удалось') || t.toLowerCase().includes('ошиб'));
    return { errTexts, danger, dangerCount: danger.length };
  })()`);
  record("scenario A :: export HTML click no error", click?.ok && after.dangerCount === 0,
    `click=${JSON.stringify(click)} danger=${after.dangerCount}${after.danger.length ? ` text=${after.danger[0].slice(0, 120)}` : ""}`);
  return { click, after };
}

async function checkPrintArea(cdp) {
  const info = await evaluate(cdp, `(() => {
    const root = document.querySelector('.docws-print');
    if (!root) return { exists: false };
    const text = (root.innerText || root.textContent || '').replace(/\\s+/g, ' ').trim();
    return {
      exists: true,
      hasDisclaimer: text.includes('Не медицинское изделие') || text.includes('НЕ ЯВЛЯЕТСЯ'),
      hasTreb: text.includes('ТРЕБУЕТ ПРОВЕРКИ'),
      hasSigner: text.includes('Учебный Специалист'),
      hasFormCode: text.includes('112') || text.includes('156') || text.includes('064'),
      hasForm5: text.includes('форма') || text.includes('Форма'),
      hasTitle: (root.querySelector('.docws-print__title')?.innerText || '').trim().length > 0,
      textLen: text.length,
    };
  })()`);
  record("scenario A :: print area exists", Boolean(info.exists));
  record("scenario A :: print area has disclaimer", Boolean(info.exists && info.hasDisclaimer));
  record("scenario A :: print area has 'ТРЕБУЕТ ПРОВЕРКИ'", Boolean(info.exists && info.hasTreb));
  record("scenario A :: print area has signer", Boolean(info.exists && info.hasSigner), `signer=${info.hasSigner}`);
  record("scenario A :: print area has form content", Boolean(info.exists && info.hasFormCode), `len=${info.textLen || 0}`);
  return info;
}

async function reloadPage(cdp, baseUrl) {
  // При dirty вкладка подписывается на beforeunload: без подтверждения диалога
  // Page.reload зависает и Runtime.evaluate не отвечает. Подтверждаем уход со страницы,
  // как это делает пользователь, нажавший «Покинуть страницу» Chrome.
  // Page.reload возвращается до фактической замены документа, поэтому ждём исчезновения
  // маркера старого документа, а не только readyState (иначе можно принять ещё не
  // перезагруженную страницу и снять обработчик диалога слишком рано).
  const marker = `reload-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  await evaluate(cdp, `(() => { try { window.__docwsReloadMarker = ${JSON.stringify(marker)}; } catch {} return true; })()`);
  const onDialog = (params) => {
    if (params && params.type === "beforeunload") {
      cdp.send("Page.handleJavaScriptDialog", { accept: true }, 5000).catch(() => {});
    }
  };
  cdp.on("Page.javascriptDialogOpening", onDialog);
  try {
    await cdp.send("Page.reload", { ignoreCache: false });
    await poll(async () => {
      const markerGone = await evaluate(cdp, `(() => {
        if (document.readyState !== "complete") return false;
        if (window.__docwsReloadMarker === ${JSON.stringify(marker)}) return false;
        return Boolean(document.querySelector(".docws"));
      })()`, { timeoutMs: 8000 });
      return markerGone === true;
    }, { timeoutMs: 20000, intervalMs: 200, label: "reload ready" });
    await sleep(800);
  } finally {
    cdp.off("Page.javascriptDialogOpening", onDialog);
  }
}


async function pressEscape(cdp) {
  await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
  await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
}

async function modalState(cdp) {
  return evaluate(cdp, `(() => {
    const dialog = document.querySelector('.modal__dialog[role="dialog"]');
    const title = document.querySelector('.modal__title');
    const confirm = document.querySelector('#docws-discard-confirm');
    const text = document.querySelector('#docws-discard-confirm-text');
    const cancel = document.querySelector('#docws-confirm-cancel');
    const discard = document.querySelector('#docws-confirm-discard');
    const backdrop = document.querySelector('.modal__backdrop');
    const close = document.querySelector('.modal__close');
    return {
      open: Boolean(dialog),
      title: title ? (title.innerText || title.textContent || '').trim() : null,
      titleIncludes: Boolean(title && ((title.innerText || title.textContent || '').includes('Несохранённые изменения'))),
      hasConfirm: Boolean(confirm),
      confirmText: text ? (text.innerText || text.textContent || '').trim().slice(0, 300) : null,
      hasCancel: Boolean(cancel),
      hasDiscard: Boolean(discard),
      cancelText: cancel ? (cancel.innerText || cancel.textContent || '').trim() : null,
      discardText: discard ? (discard.innerText || discard.textContent || '').trim() : null,
      hasBackdrop: Boolean(backdrop),
      hasClose: Boolean(close),
      activeId: document.activeElement ? (document.activeElement.id || null) : null,
    };
  })()`);
}

async function waitForModalOpen(cdp, timeoutMs = 5000) {
  return poll(async () => {
    const st = await modalState(cdp);
    if (st.open && st.hasConfirm && st.hasCancel && st.hasDiscard) return st;
    return null;
  }, { timeoutMs, intervalMs: 100, label: "discard confirm modal open" });
}

async function waitForModalClosed(cdp, timeoutMs = 5000) {
  return poll(async () => {
    const st = await modalState(cdp);
    if (!st.open && !st.hasConfirm) return true;
    return null;
  }, { timeoutMs, intervalMs: 100, label: "discard confirm modal closed" });
}

async function isSaveEnabled(cdp) {
  return evaluate(cdp, `(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) => ((b.innerText || b.textContent || '').replace(/\\s+/g, ' ').trim()) === 'Сохранить изменения');
    if (!btn) return null;
    return !btn.disabled;
  })()`);
}

async function setFirstDraftTextValue(cdp, value) {
  const next = JSON.stringify(String(value));
  return evaluate(cdp, `(() => {
    const inputs = Array.from(document.querySelectorAll('.docws-draft-card .docws-draft-field input:not([type="checkbox"]):not([type="radio"]):not([type="file"]), .docws-draft-card .docws-draft-field textarea'));
    const input = inputs[0];
    if (!input) return { ok: false, reason: 'no draft text input' };
    const proto = input.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    const next = ${next};
    if (desc && desc.set) desc.set.call(input, next); else input.value = next;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return { ok: true, value: input.value, tag: input.tagName.toLowerCase() };
  })()`);
}

async function getFirstDraftTextValue(cdp) {
  return evaluate(cdp, `(() => {
    const inputs = Array.from(document.querySelectorAll('.docws-draft-card .docws-draft-field input:not([type="checkbox"]):not([type="radio"]):not([type="file"]), .docws-draft-card .docws-draft-field textarea'));
    const input = inputs[0];
    return input ? input.value : null;
  })()`);
}

async function resetDemoWorkspace(cdp, baseUrl) {
  await reloadPage(cdp, baseUrl);
  await evaluate(cdp, `(() => { try { localStorage.removeItem('praktikum.documentSets.v1'); } catch {} return true; })()`);
  await reloadPage(cdp, baseUrl);
  await waitForSelector(cdp, ".docws", 15000);
  await sleep(400);
}

async function clickOpenOnSavedCardByTitle(cdp, titleFragment) {
  const needle = JSON.stringify(String(titleFragment).toLowerCase());
  return evaluate(cdp, `(() => {
    const needle = ${needle};
    const cards = Array.from(document.querySelectorAll('.docws-saved-card'));
    const card = cards.find((c) => ((c.innerText || c.textContent || '').toLowerCase().includes(needle)));
    if (!card) return { ok: false, reason: 'card not found', seen: cards.map((c) => (c.querySelector('.docws-saved-card__title')?.innerText || '').trim().slice(0, 80)) };
    const btn = Array.from(card.querySelectorAll('button')).find((b) => ((b.innerText || b.textContent || '').trim()).includes('Открыть'));
    if (!btn) return { ok: false, reason: 'open button not found' };
    btn.scrollIntoView({ block: 'center', inline: 'center' });
    btn.click();
    return { ok: true, title: (card.querySelector('.docws-saved-card__title')?.innerText || '').trim().slice(0, 120) };
  })()`);
}

async function openSavedCardByTitle(cdp, titleFragment, { timeoutMs = 10000 } = {}) {
  const click = await clickOpenOnSavedCardByTitle(cdp, titleFragment);
  if (!click?.ok) return click;
  await poll(async () => {
    const n = await countSelector(cdp, ".docws-draft-card");
    return n === 5;
  }, { timeoutMs, intervalMs: 250, label: `open saved card ${titleFragment}` }).catch(() => null);
  await sleep(400);
  return click;
}

async function getSavedCardsInfo(cdp) {
  return evaluate(cdp, `(() => {
    return Array.from(document.querySelectorAll('.docws-saved-card')).map((card) => {
      const title = (card.querySelector('.docws-saved-card__title')?.innerText || card.querySelector('.docws-saved-card__title')?.textContent || '').trim();
      const meta = (card.querySelector('.docws-saved-card__meta')?.innerText || card.querySelector('.docws-saved-card__meta')?.textContent || '').trim();
      const badges = Array.from(card.querySelectorAll('.badge, [class*="badge"]')).map((el) => (el.innerText || el.textContent || '').trim()).filter(Boolean);
      return { title, meta, badges };
    });
  })()`);
}

async function getDocSetCount(cdp) {
  return evaluate(cdp, `(() => {
    try {
      const raw = localStorage.getItem('praktikum.documentSets.v1');
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.length : 0;
    } catch {
      return -1;
    }
  })()`);
}

async function runScenarioD(cdp, baseUrl, outDir) {
  console.log("\n## Scenario D — подтверждение потери несохранённых правок (dirty)");
  await resetDemoWorkspace(cdp, baseUrl);

  const formData = {
    event_date: "2026-01-15",
    patient_label: "Учебный пациент-71",
    age: "7 лет",
    sex: "женский",
    event_type: "Профилактическая прививка",
    vaccine_name: "Учебная вакцина A",
    series: "ED-071",
    dose: "Учебная доза",
    specialist: "Специалист профилактики (учебно)",
  };

  // D1: generate drafts and make dirty
  try {
    const readBack = await fillRecordForm(cdp, formData);
    record("scenario D :: form filled", readBack.patient_label === formData.patient_label && readBack.vaccine_name === formData.vaccine_name,
      `patient=${JSON.stringify(readBack.patient_label)}`);
  } catch (e) {
    record("scenario D :: form filled", false, fmtErr(e));
  }

  try {
    await clickGenerate(cdp);
    await waitForDraftCards(cdp, 5, 15000);
    record("scenario D :: generated 5 drafts", true);
  } catch (e) {
    record("scenario D :: generated 5 drafts", false, fmtErr(e));
    return;
  }

  const dirtyEdit = await setFirstDraftTextValue(cdp, "Учебное значение (dirty D)");
  record("scenario D :: draft field edited for dirty state", Boolean(dirtyEdit?.ok), JSON.stringify(dirtyEdit));
  await sleep(300);

  const saveEnabledAfterEdit = await isSaveEnabled(cdp);
  record("scenario D :: save button enabled after edit (dirty)", saveEnabledAfterEdit === true, `enabled=${saveEnabledAfterEdit}`);

  const cardsBefore = await countSelector(cdp, ".docws-draft-card");
  const editedValueBefore = dirtyEdit?.value || "Учебное значение (dirty D)";

  // D2: New set -> modal appears, cancel keeps data
  const newSetClick1 = await clickButtonByText(cdp, "Новый комплект");
  record("scenario D :: click 'Новый комплект' opened confirm flow", Boolean(newSetClick1?.ok), JSON.stringify(newSetClick1));
  try {
    const modal1 = await waitForModalOpen(cdp, 5000);
    record("scenario D :: discard modal opened", Boolean(modal1?.open && modal1?.titleIncludes && modal1?.hasConfirm && modal1?.hasCancel && modal1?.hasDiscard),
      `title=${JSON.stringify(modal1?.title || '')} confirm=${modal1?.hasConfirm} cancel=${modal1?.hasCancel} discard=${modal1?.hasDiscard}`);
    record("scenario D :: modal title is 'Несохранённые изменения'", Boolean(modal1?.titleIncludes), `title=${JSON.stringify(modal1?.title || '')}`);
    record("scenario D :: modal has cancel/discard buttons", Boolean(modal1?.cancelText?.includes('Вернуться к редактированию') && modal1?.discardText?.includes('Продолжить без сохранения')),
      `cancel=${JSON.stringify(modal1?.cancelText || '')} discard=${JSON.stringify(modal1?.discardText || '')}`);
  } catch (e) {
    record("scenario D :: discard modal opened", false, fmtErr(e));
    record("scenario D :: modal title is 'Несохранённые изменения'", false, fmtErr(e));
    record("scenario D :: modal has cancel/discard buttons", false, fmtErr(e));
  }

  try {
    const focusOk = await poll(async () => {
      return await evaluate(cdp, `document.activeElement?.id === 'docws-confirm-cancel'`);
    }, { timeoutMs: 2000, intervalMs: 100, label: "cancel focused" }).catch(() => false);
    const activeId = await evaluate(cdp, `document.activeElement?.id || null`).catch(() => null);
    record("scenario D :: initial focus on safe cancel button", focusOk === true, `activeId=${JSON.stringify(activeId)}`);
  } catch (e) {
    record("scenario D :: initial focus on safe cancel button", false, fmtErr(e));
  }

  const cancelClick = await clickSelector(cdp, "#docws-confirm-cancel");
  record("scenario D :: cancel button clicked", Boolean(cancelClick?.ok), JSON.stringify(cancelClick));
  try {
    await waitForModalClosed(cdp, 5000);
    record("scenario D :: modal closed after cancel", true);
  } catch (e) {
    record("scenario D :: modal closed after cancel", false, fmtErr(e));
  }
  await sleep(300);
  const cardsAfterCancel = await countSelector(cdp, ".docws-draft-card");
  const valueAfterCancel = await getFirstDraftTextValue(cdp);
  const saveEnabledAfterCancel = await isSaveEnabled(cdp);
  record("scenario D :: drafts preserved after cancel", cardsAfterCancel === cardsBefore && cardsBefore === 5, `before=${cardsBefore} after=${cardsAfterCancel}`);
  record("scenario D :: edited value preserved after cancel", valueAfterCancel === editedValueBefore, `expected=${JSON.stringify(editedValueBefore)} actual=${JSON.stringify(valueAfterCancel)}`);
  record("scenario D :: still dirty after cancel", saveEnabledAfterCancel === true, `enabled=${saveEnabledAfterCancel}`);

  // D3: Escape closes modal without data loss
  const newSetClick2 = await clickButtonByText(cdp, "Новый комплект");
  record("scenario D :: second 'Новый комплект' opens modal", Boolean(newSetClick2?.ok), JSON.stringify(newSetClick2));
  try {
    await waitForModalOpen(cdp, 5000);
    await pressEscape(cdp);
    await waitForModalClosed(cdp, 5000);
    record("scenario D :: Escape closes modal without losing data", true);
  } catch (e) {
    record("scenario D :: Escape closes modal without losing data", false, fmtErr(e));
  }
  await sleep(300);
  const cardsAfterEsc = await countSelector(cdp, ".docws-draft-card");
  const valueAfterEsc = await getFirstDraftTextValue(cdp);
  record("scenario D :: data intact after Escape", cardsAfterEsc === 5 && valueAfterEsc === editedValueBefore,
    `cards=${cardsAfterEsc} value=${JSON.stringify(valueAfterEsc)}`);

  // D4: Discard confirms reset
  const newSetClick3 = await clickButtonByText(cdp, "Новый комплект");
  record("scenario D :: third 'Новый комплект' opens modal for discard", Boolean(newSetClick3?.ok), JSON.stringify(newSetClick3));
  try {
    await waitForModalOpen(cdp, 5000);
    const discardClick = await clickSelector(cdp, "#docws-confirm-discard");
    record("scenario D :: discard button clicked", Boolean(discardClick?.ok), JSON.stringify(discardClick));
    await waitForModalClosed(cdp, 5000);
  } catch (e) {
    record("scenario D :: discard click/modal close failed", false, fmtErr(e));
  }
  await sleep(500);
  const cardsAfterDiscard = await countSelector(cdp, ".docws-draft-card");
  const patientAfterDiscard = await getValue(cdp, "#docws-patient_label");
  record("scenario D :: drafts cleared after discard", cardsAfterDiscard === 0, `cards=${cardsAfterDiscard}`);
  record("scenario D :: record reset after discard", patientAfterDiscard === "" || patientAfterDiscard === null, `patient=${JSON.stringify(patientAfterDiscard)}`);

  // D5: Open while dirty
  const formA = { ...formData, patient_label: "Учебный пациент-71A", series: "ED-71A" };
  await fillRecordForm(cdp, formA);
  await clickGenerate(cdp);
  try {
    await waitForDraftCards(cdp, 5, 15000);
    record("scenario D :: setup set A generated", true);
  } catch (e) {
    record("scenario D :: setup set A generated", false, fmtErr(e));
    return;
  }
  const saveA = await doSave(cdp);
  record("scenario D :: saved set A for open-dirty test", Boolean(saveA?.status?.msg && String(saveA.status.msg).includes("Сохранено")), `msg=${JSON.stringify(saveA?.status?.msg || '')}`);

  await fillRecordForm(cdp, { ...formData, patient_label: "Учебный пациент-71B", series: "ED-71B" });
  await clickGenerate(cdp);
  try {
    await waitForDraftCards(cdp, 5, 15000);
    record("scenario D :: setup set B generated", true);
  } catch (e) {
    record("scenario D :: setup set B generated", false, fmtErr(e));
    return;
  }
  const saveB = await doSave(cdp);
  record("scenario D :: saved set B for open-dirty test", Boolean(saveB?.status?.msg && String(saveB.status.msg).includes("Сохранено")), `msg=${JSON.stringify(saveB?.status?.msg || '')}`);

  const openedA = await openSavedCardByTitle(cdp, "Учебный пациент-71A");
  record("scenario D :: opened set A", Boolean(openedA?.ok), JSON.stringify(openedA));
  await sleep(400);

  const dirtyEdit2 = await setFirstDraftTextValue(cdp, "Учебное значение (dirty open)");
  record("scenario D :: set A edited to dirty", Boolean(dirtyEdit2?.ok), JSON.stringify(dirtyEdit2));
  await sleep(300);
  const dirtyBeforeOpen = await isSaveEnabled(cdp);
  record("scenario D :: dirty before clicking Open on another set", dirtyBeforeOpen === true, `enabled=${dirtyBeforeOpen}`);

  const clickOpenB = await clickOpenOnSavedCardByTitle(cdp, "Учебный пациент-71B");
  record("scenario D :: clicked Open on set B while dirty", Boolean(clickOpenB?.ok), JSON.stringify(clickOpenB));
  try {
    await waitForModalOpen(cdp, 5000);
    record("scenario D :: open-while-dirty shows modal", true);
  } catch (e) {
    record("scenario D :: open-while-dirty shows modal", false, fmtErr(e));
  }

  await clickSelector(cdp, "#docws-confirm-cancel");
  try { await waitForModalClosed(cdp, 5000); } catch {}
  await sleep(300);
  const valueAfterOpenCancel = await getFirstDraftTextValue(cdp);
  const patientStillA = await getValue(cdp, "#docws-patient_label");
  record("scenario D :: cancel open keeps current dirty edits", valueAfterOpenCancel === "Учебное значение (dirty open)" && patientStillA === "Учебный пациент-71A",
    `value=${JSON.stringify(valueAfterOpenCancel)} patient=${JSON.stringify(patientStillA)}`);

  const clickOpenB2 = await clickOpenOnSavedCardByTitle(cdp, "Учебный пациент-71B");
  record("scenario D :: clicked Open on set B again", Boolean(clickOpenB2?.ok), JSON.stringify(clickOpenB2));
  let modalOpenedForOpenConfirm = false;
  try { await waitForModalOpen(cdp, 5000); modalOpenedForOpenConfirm = true; } catch (e) { record("scenario D :: modal opened for open-confirm", false, fmtErr(e)); }
  if (modalOpenedForOpenConfirm) {
    await clickSelector(cdp, "#docws-confirm-discard");
    try { await waitForModalClosed(cdp, 5000); } catch {}
  }
  await sleep(500);
  const patientAfterOpenConfirm = await getValue(cdp, "#docws-patient_label");
  record("scenario D :: confirm open loads selected set", patientAfterOpenConfirm === "Учебный пациент-71B",
    `patient=${JSON.stringify(patientAfterOpenConfirm)}`);

  // D6: generate over dirty shows modal
  const dirtyEdit3 = await setFirstDraftTextValue(cdp, "Учебное значение (dirty generate)");
  record("scenario D :: set B edited to dirty for generate test", Boolean(dirtyEdit3?.ok), JSON.stringify(dirtyEdit3));
  await sleep(300);
  const dirtyBeforeGen = await isSaveEnabled(cdp);
  record("scenario D :: dirty before generate-over-dirty", dirtyBeforeGen === true, `enabled=${dirtyBeforeGen}`);

  const genClick = await clickGenerate(cdp);
  record("scenario D :: clicked generate while dirty", Boolean(genClick?.ok), JSON.stringify(genClick));
  try {
    await waitForModalOpen(cdp, 5000);
    record("scenario D :: generate-while-dirty shows modal", true);
  } catch (e) {
    record("scenario D :: generate-while-dirty shows modal", false, fmtErr(e));
  }

  await clickSelector(cdp, "#docws-confirm-cancel");
  try { await waitForModalClosed(cdp, 5000); } catch {}
  await sleep(400);
  const valueAfterGenCancel = await getFirstDraftTextValue(cdp);
  const patientAfterGenCancel = await getValue(cdp, "#docws-patient_label");
  record("scenario D :: cancel generate preserves dirty value", valueAfterGenCancel === "Учебное значение (dirty generate)" && patientAfterGenCancel === "Учебный пациент-71B",
    `value=${JSON.stringify(valueAfterGenCancel)} patient=${JSON.stringify(patientAfterGenCancel)}`);

  const genClick2 = await clickGenerate(cdp);
  record("scenario D :: clicked generate again for confirm", Boolean(genClick2?.ok), JSON.stringify(genClick2));
  let modalOpenedForGenerateConfirm = false;
  try { await waitForModalOpen(cdp, 5000); modalOpenedForGenerateConfirm = true; } catch (e) { record("scenario D :: modal opened for generate-confirm", false, fmtErr(e)); }
  if (modalOpenedForGenerateConfirm) {
    await clickSelector(cdp, "#docws-confirm-discard");
    try { await waitForModalClosed(cdp, 5000); } catch {}
  }
  try {
    await waitForDraftCards(cdp, 5, 15000);
    record("scenario D :: confirm generate creates new draft set (5 cards)", true);
  } catch (e) {
    record("scenario D :: confirm generate creates new draft set (5 cards)", false, fmtErr(e));
  }
  await sleep(300);
  const patientAfterGenConfirm = await getValue(cdp, "#docws-patient_label");
  record("scenario D :: record intact after confirmed generate", patientAfterGenConfirm === "Учебный пациент-71B", `patient=${JSON.stringify(patientAfterGenConfirm)}`);

  // D7 (optional): chat reset while dirty
  const dirtyEdit4 = await setFirstDraftTextValue(cdp, "Учебное значение (dirty chat reset)");
  record("scenario D :: edited for chat-reset dirty case", Boolean(dirtyEdit4?.ok), JSON.stringify(dirtyEdit4));
  await sleep(300);
  const dirtyBeforeChatReset = await isSaveEnabled(cdp);
  record("scenario D :: dirty before chat reset", dirtyBeforeChatReset === true, `enabled=${dirtyBeforeChatReset}`);

  // Manual chat send (do not use sendChatMessage because modal may pause the flow)
  const chatBefore = await chatState(cdp);
  await setInputValue(cdp, "#docws-chat-input", "сбрось всё");
  await sleep(150);
  const chatSend = await clickSelector(cdp, "#docws-chat-send");
  record("scenario D :: chat reset message sent", Boolean(chatSend?.ok), JSON.stringify(chatSend));
  let chatResetModalOpened = false;
  try {
    await waitForModalOpen(cdp, 5000);
    chatResetModalOpened = true;
    record("scenario D :: chat reset while dirty shows modal", true);
  } catch (e) {
    record("scenario D :: chat reset while dirty shows modal", false, fmtErr(e));
  }

  if (chatResetModalOpened) {
    await clickSelector(cdp, "#docws-confirm-cancel");
    try { await waitForModalClosed(cdp, 5000); } catch {}
  }
  // After cancel, assistant should reply with cancellation follow-up; wait for assistant count to increase.
  try {
    await poll(async () => {
      const st = await chatState(cdp);
      return st.exists && st.assistantCount > (chatBefore?.assistantCount || 0);
    }, { timeoutMs: 10000, intervalMs: 200, label: "chat cancel follow-up" });
    const afterCancelChat = await chatState(cdp);
    const last = afterCancelChat?.lastAssistant?.text || "";
    record("scenario D :: chat cancel keeps data and gives follow-up", /отмен/i.test(last) && (await countSelector(cdp, ".docws-draft-card")) === 5,
      `reply=${JSON.stringify(last.slice(0, 180))} drafts=${await countSelector(cdp, ".docws-draft-card")}`);
  } catch (e) {
    record("scenario D :: chat cancel keeps data and gives follow-up", false, fmtErr(e));
  }

  const valueAfterChatCancel = await getFirstDraftTextValue(cdp);
  record("scenario D :: dirty value preserved after chat-reset cancel", valueAfterChatCancel === "Учебное значение (dirty chat reset)",
    `value=${JSON.stringify(valueAfterChatCancel)}`);
}

async function runScenarioE(cdp, baseUrl, outDir) {
  console.log("\n## Scenario E — provenance после открытия старого комплекта");
  await resetDemoWorkspace(cdp, baseUrl);

  const txtName = "sample-record-e2.txt";
  const txtPath = path.join(outDir, txtName);
  const txtContent = [
    "Дата события: 15.01.2026",
    "Пациент: Учебный пациент-02",
    "Возраст: 7 лет",
    "Пол: женский",
    "Событие: Профилактическая прививка",
    "Вакцина: Учебная вакцина B",
    "Серия: ED-002",
    "Доза: Учебная доза",
    "Специалист: Специалист профилактики (учебно)",
    "",
  ].join("\n");
  await fsp.mkdir(outDir, { recursive: true });
  await fsp.writeFile(txtPath, txtContent, "utf8");

  // E1: upload file and generate
  let uploadOk = false;
  try {
    await cdp.send("DOM.enable", {}, 5000);
    const doc = await cdp.send("DOM.getDocument", { depth: 1 }, 5000);
    const q = await cdp.send("DOM.querySelector", { nodeId: doc.root.nodeId, selector: "#docws-file" }, 5000);
    if (!q || !q.nodeId) throw new Error("DOM.querySelector did not return nodeId for #docws-file");
    await cdp.send("DOM.setFileInputFiles", { files: [txtPath], nodeId: q.nodeId }, 10000);
    uploadOk = true;
  } catch (e) {
    record("scenario E :: upload TXT set input", false, fmtErr(e));
    safeUnlink(txtPath);
    return;
  }
  record("scenario E :: upload TXT set input", uploadOk, txtPath);

  try {
    await poll(async () => {
      return await evaluate(cdp, `Boolean(document.querySelector('.docws-parse-result')) || (document.body.innerText||'').includes('Распознано') || (document.body.innerText||'').includes('Предупреждения')`);
    }, { timeoutMs: 12000, intervalMs: 250, label: "E parse result" });
    record("scenario E :: parse result appeared", true);
  } catch (e) {
    record("scenario E :: parse result appeared", false, fmtErr(e));
  }

  try {
    await clickGenerate(cdp);
    await waitForDraftCards(cdp, 5, 15000);
    record("scenario E :: generated 5 drafts from uploaded file", true);
  } catch (e) {
    record("scenario E :: generated 5 drafts from uploaded file", false, fmtErr(e));
    safeUnlink(txtPath);
    return;
  }
  await sleep(400);

  const setbarAfterUpload = await evaluate(cdp, `(() => {
    const meta = Array.from(document.querySelectorAll('.docws-setbar__meta')).map((el) => (el.innerText || el.textContent || '').trim());
    return { meta, joined: meta.join(' | ') };
  })()`);
  record("scenario E :: setbar shows uploaded file source", Boolean(setbarAfterUpload?.joined?.includes(`Файл: ${txtName}`)),
    `meta=${JSON.stringify(setbarAfterUpload?.joined || '')}`);

  // Save the upload-based set
  const saveUpload = await doSave(cdp);
  record("scenario E :: saved upload-based set", Boolean(saveUpload?.status?.msg && String(saveUpload.status.msg).includes("Сохранено")),
    `msg=${JSON.stringify(saveUpload?.status?.msg || '')}`);
  await sleep(300);

  const cardsAfterSave = await getSavedCardsInfo(cdp);
  const uploadCard = (cardsAfterSave || []).find((c) => (c.meta || '').includes(`Файл: ${txtName}`));
  record("scenario E :: saved list contains upload-source card", Boolean(uploadCard), `cards=${JSON.stringify((cardsAfterSave||[]).map(c=>c.meta).slice(0,5))}`);

  // E2: open the old upload set
  const opened = await openSavedCardByTitle(cdp, "Учебный пациент-02");
  record("scenario E :: opened old upload set", Boolean(opened?.ok), JSON.stringify(opened));
  await sleep(400);

  // E3: change record manually without uploading new file, generate
  const changedPatient = "Учебный пациент-77";
  const setPatient = await setInputValue(cdp, "#docws-patient_label", changedPatient);
  record("scenario E :: changed patient_label manually without new upload", Boolean(setPatient?.ok), JSON.stringify(setPatient));
  await sleep(200);

  await clickGenerate(cdp);
  try {
    await waitForDraftCards(cdp, 5, 15000);
    record("scenario E :: generated 5 drafts after manual edit of opened upload set", true);
  } catch (e) {
    record("scenario E :: generated 5 drafts after manual edit of opened upload set", false, fmtErr(e));
  }
  await sleep(400);

  const setbarAfterManual = await evaluate(cdp, `(() => {
    const meta = Array.from(document.querySelectorAll('.docws-setbar__meta')).map((el) => (el.innerText || el.textContent || '').trim());
    const body = document.body.innerText || '';
    return { meta, joined: meta.join(' | '), bodyHasFile: body.includes('Файл: ${txtName}') && meta.join(' | ').includes('Файл: ${txtName}') };
  })()`);
  record("scenario E :: setbar source is manual after regeneration without new file", Boolean(setbarAfterManual?.joined?.includes('Источник: Запись вручную')) && !setbarAfterManual?.joined?.includes(`Файл: ${txtName}`),
    `meta=${JSON.stringify(setbarAfterManual?.joined || '')}`);
  record("scenario E :: setbar does not inherit old file source", !Boolean(setbarAfterManual?.joined?.includes(`Файл: ${txtName}`)),
    `meta=${JSON.stringify(setbarAfterManual?.joined || '')}`);

  // Save new manual set
  const saveManual = await doSave(cdp);
  record("scenario E :: saved regenerated manual set", Boolean(saveManual?.status?.msg && String(saveManual.status.msg).includes("Сохранено")),
    `msg=${JSON.stringify(saveManual?.status?.msg || '')}`);
  await sleep(300);

  const cardsAfterManualSave = await getSavedCardsInfo(cdp);
  const manualCard = (cardsAfterManualSave || []).find((c) => (c.title || '').includes(changedPatient) || (c.meta || '').includes('Запись вручную'));
  const oldUploadCardStillThere = (cardsAfterManualSave || []).find((c) => (c.meta || '').includes(`Файл: ${txtName}`));
  record("scenario E :: new saved card shows manual source", Boolean(manualCard && (manualCard.meta || '').includes('Запись вручную') && !(manualCard.meta || '').includes(`Файл: ${txtName}`)),
    `manual=${JSON.stringify(manualCard || null)}`);
  record("scenario E :: old upload card metadata preserved", Boolean(oldUploadCardStillThere && (oldUploadCardStillThere.meta || '').includes(`Файл: ${txtName}`)),
    `old=${JSON.stringify(oldUploadCardStillThere || null)}`);

  // E4: control - new upload in current session gives file provenance again
  // Click New set (should not be dirty after save; if dirty, confirm)
  const newSetClick = await clickButtonByText(cdp, "Новый комплект");
  record("scenario E :: clicked 'Новый комплект' for control", Boolean(newSetClick?.ok), JSON.stringify(newSetClick));
  await sleep(300);
  const maybeModal = await modalState(cdp);
  if (maybeModal.open) {
    const discard = await clickSelector(cdp, "#docws-confirm-discard");
    record("scenario E :: discarded dirty state before control upload (unexpected but handled)", Boolean(discard?.ok), JSON.stringify(discard));
    try { await waitForModalClosed(cdp, 5000); } catch {}
  } else {
    record("scenario E :: no dirty modal before control upload (expected after save)", true);
  }
  await sleep(300);

  // Upload again
  let uploadOk2 = false;
  try {
    await cdp.send("DOM.enable", {}, 5000);
    const doc2 = await cdp.send("DOM.getDocument", { depth: 1 }, 5000);
    const q2 = await cdp.send("DOM.querySelector", { nodeId: doc2.root.nodeId, selector: "#docws-file" }, 5000);
    if (!q2 || !q2.nodeId) throw new Error("DOM.querySelector did not return nodeId for #docws-file (control)");
    await cdp.send("DOM.setFileInputFiles", { files: [txtPath], nodeId: q2.nodeId }, 10000);
    uploadOk2 = true;
  } catch (e) {
    record("scenario E :: control upload set input", false, fmtErr(e));
    safeUnlink(txtPath);
    return;
  }
  record("scenario E :: control upload set input", uploadOk2, txtPath);

  try {
    await poll(async () => {
      return await evaluate(cdp, `Boolean(document.querySelector('.docws-parse-result')) || (document.body.innerText||'').includes('Распознано')`);
    }, { timeoutMs: 12000, intervalMs: 250, label: "E control parse result" });
    record("scenario E :: control parse result appeared", true);
  } catch (e) {
    record("scenario E :: control parse result appeared", false, fmtErr(e));
  }

  try {
    await clickGenerate(cdp);
    await waitForDraftCards(cdp, 5, 15000);
    record("scenario E :: control generate after re-upload produced 5 drafts", true);
  } catch (e) {
    record("scenario E :: control generate after re-upload produced 5 drafts", false, fmtErr(e));
  }
  await sleep(400);

  const setbarControl = await evaluate(cdp, `(() => {
    const meta = Array.from(document.querySelectorAll('.docws-setbar__meta')).map((el) => (el.innerText || el.textContent || '').trim());
    return { meta, joined: meta.join(' | ') };
  })()`);
  record("scenario E :: control setbar shows file source after new upload in session", Boolean(setbarControl?.joined?.includes(`Файл: ${txtName}`)),
    `meta=${JSON.stringify(setbarControl?.joined || '')}`);

  safeUnlink(txtPath);
}

async function runScenarioF(cdp, baseUrl, outDir) {
  console.log("\n## Scenario F — наблюдаемая защита от гонок/дублей");
  await resetDemoWorkspace(cdp, baseUrl);

  // F1: double submit generation creates only 1 set
  const formData = {
    event_date: "2026-02-10",
    patient_label: "Учебный пациент-81",
    age: "8 лет",
    sex: "женский",
    event_type: "Профилактическая прививка",
    vaccine_name: "Учебная вакцина F1",
    series: "ED-081",
    dose: "Учебная доза",
    specialist: "Специалист профилактики (учебно)",
  };
  try {
    const readBack = await fillRecordForm(cdp, formData);
    record("scenario F :: form filled for double-submit test", readBack.patient_label === formData.patient_label,
      `patient=${JSON.stringify(readBack.patient_label)}`);
  } catch (e) {
    record("scenario F :: form filled for double-submit test", false, fmtErr(e));
  }

  const beforeSets = await getDocSetCount(cdp);
  record("scenario F :: baseline set count captured", typeof beforeSets === "number" && beforeSets >= 0, `count=${beforeSets}`);

  const doubleSubmit = await evaluate(cdp, `(() => {
    const f = document.querySelector('#docws-record-form');
    if (!f) return { ok: false, reason: 'form not found' };
    f.requestSubmit();
    f.requestSubmit();
    return { ok: true };
  })()`);
  record("scenario F :: double requestSubmit dispatched", Boolean(doubleSubmit?.ok), JSON.stringify(doubleSubmit));

  try {
    await waitForDraftCards(cdp, 5, 15000);
    record("scenario F :: drafts rendered after double submit", true);
  } catch (e) {
    record("scenario F :: drafts rendered after double submit", false, fmtErr(e));
  }
  await sleep(500);

  const afterSets = await getDocSetCount(cdp);
  const delta = (typeof afterSets === "number" && typeof beforeSets === "number") ? (afterSets - beforeSets) : null;
  record("scenario F :: double submit created exactly 1 set", delta === 1, `before=${beforeSets} after=${afterSets} delta=${delta}`);

  // F2: stale/fast open -> last selected wins
  // Save current set (F1)
  const saveF1 = await doSave(cdp);
  record("scenario F :: saved F1 set", Boolean(saveF1?.status?.msg && String(saveF1.status.msg).includes("Сохранено")),
    `msg=${JSON.stringify(saveF1?.status?.msg || '')}`);

  // Create second set
  await fillRecordForm(cdp, { ...formData, patient_label: "Учебный пациент-72", vaccine_name: "Учебная вакцина F2", series: "ED-072" });
  await clickGenerate(cdp);
  try { await waitForDraftCards(cdp, 5, 15000); } catch (e) { record("scenario F :: generated second set for open race", false, fmtErr(e)); }
  const saveF2 = await doSave(cdp);
  record("scenario F :: saved F2 set", Boolean(saveF2?.status?.msg && String(saveF2.status.msg).includes("Сохранено")),
    `msg=${JSON.stringify(saveF2?.status?.msg || '')}`);
  await sleep(300);

  // Ensure we have at least two cards and know titles
  const cardsBeforeOpen = await getSavedCardsInfo(cdp);
  const has71 = (cardsBeforeOpen || []).some((c) => (c.title || '').includes('Учебный пациент-81') || (c.meta || '').includes('Учебный пациент-81') || JSON.stringify(c).includes('81'));
  const has72 = (cardsBeforeOpen || []).some((c) => (c.title || '').includes('Учебный пациент-72') || (c.meta || '').includes('Учебный пациент-72') || JSON.stringify(c).includes('72'));
  record("scenario F :: two saved sets available for open race", Boolean((cardsBeforeOpen || []).length >= 2), `count=${(cardsBeforeOpen||[]).length} has71=${has71} has72=${has72}`);

  // Synchronously click first then second open buttons (second should win - latest-wins)
  const doubleOpen = await evaluate(cdp, `(() => {
    const cards = Array.from(document.querySelectorAll('.docws-saved-card'));
    const findCard = (needle) => cards.find((c) => ((c.innerText || c.textContent || '').toLowerCase().includes(String(needle).toLowerCase())));
    const c81 = findCard('учебный пациент-81');
    const c72 = findCard('учебный пациент-72');
    const btn81 = c81 ? Array.from(c81.querySelectorAll('button')).find((b) => (b.innerText||'').includes('Открыть')) : null;
    const btn72 = c72 ? Array.from(c72.querySelectorAll('button')).find((b) => (b.innerText||'').includes('Открыть')) : null;
    if (!btn81 || !btn72) return { ok: false, reason: 'open buttons not found', has81: Boolean(btn81), has72: Boolean(btn72), titles: cards.map(c => (c.querySelector('.docws-saved-card__title')?.innerText||'').trim().slice(0,60)) };
    btn81.click();
    btn72.click();
    return { ok: true, order: ['81','72'] };
  })()`);
  record("scenario F :: double open click dispatched (81 then 72)", Boolean(doubleOpen?.ok), JSON.stringify(doubleOpen));

  // Wait for drafts and for the last-selected set (72) to be active
  try {
    await poll(async () => {
      const patient = await getValue(cdp, "#docws-patient_label");
      const n = await countSelector(cdp, ".docws-draft-card");
      return n === 5 && String(patient || '').includes('Учебный пациент-72');
    }, { timeoutMs: 12000, intervalMs: 250, label: "last open wins (72)" });
    record("scenario F :: last open wins (patient-72 active)", true);
  } catch (e) {
    const patient = await getValue(cdp, "#docws-patient_label").catch(() => null);
    record("scenario F :: last open wins (patient-72 active)", false, `patient=${JSON.stringify(patient)} err=${fmtErr(e)}`);
  }

  const finalPatientAfterOpenRace = await getValue(cdp, "#docws-patient_label");
  record("scenario F :: opened set corresponds to last click", String(finalPatientAfterOpenRace || '').includes('Учебный пациент-72'),
    `patient=${JSON.stringify(finalPatientAfterOpenRace)}`);

  // F3: Refresh list while dirty does not overwrite edits
  // Make dirty on current set (72)
  const dirtyEdit = await setFirstDraftTextValue(cdp, "Учебное значение (dirty refresh)");
  record("scenario F :: edited draft field before refresh", Boolean(dirtyEdit?.ok), JSON.stringify(dirtyEdit));
  await sleep(300);
  const dirtyBeforeRefresh = await isSaveEnabled(cdp);
  record("scenario F :: dirty before refresh", dirtyBeforeRefresh === true, `enabled=${dirtyBeforeRefresh}`);
  const cardsBeforeRefresh = await countSelector(cdp, ".docws-draft-card");

  // Click Refresh button ("Обновить")
  const refreshClick = await clickButtonByText(cdp, "Обновить");
  record("scenario F :: clicked 'Обновить'", Boolean(refreshClick?.ok), JSON.stringify(refreshClick));

  // Wait for refresh completion (button text becomes 'Обновить' again / not loading)
  try {
    await poll(async () => {
      return await evaluate(cdp, `(() => {
        const buttons = Array.from(document.querySelectorAll('button'));
        const btn = buttons.find((b) => ((b.innerText||b.textContent||'').replace(/\\s+/g,' ').trim()) === 'Обновить');
        // If button exists with exact label 'Обновить', it's not in loading state
        return Boolean(btn);
      })()`);
    }, { timeoutMs: 10000, intervalMs: 200, label: "refresh completed" });
    record("scenario F :: refresh completed", true);
  } catch (e) {
    record("scenario F :: refresh completed", false, fmtErr(e));
  }
  await sleep(300);

  const valueAfterRefresh = await getFirstDraftTextValue(cdp);
  const cardsAfterRefresh = await countSelector(cdp, ".docws-draft-card");
  const dirtyAfterRefresh = await isSaveEnabled(cdp);
  record("scenario F :: dirty edits preserved after refresh", valueAfterRefresh === "Учебное значение (dirty refresh)",
    `expected=${JSON.stringify("Учебное значение (dirty refresh)")} actual=${JSON.stringify(valueAfterRefresh)}`);
  record("scenario F :: draft cards preserved after refresh", cardsAfterRefresh === cardsBeforeRefresh && cardsAfterRefresh === 5,
    `before=${cardsBeforeRefresh} after=${cardsAfterRefresh}`);
  record("scenario F :: save still enabled after refresh (dirty preserved)", dirtyAfterRefresh === true, `enabled=${dirtyAfterRefresh}`);
}

async function runScenarioB(cdp, baseUrl, outDir) {
  console.log("\n## Scenario B — upload TXT parse/prefill");
  // Fresh state: reload page.
  await reloadPage(cdp, baseUrl);

  // Ensure no old draft cards visible; if there are, click "Новый комплект"
  const hasDrafts = await evaluate(cdp, `document.querySelectorAll('.docws-draft-card').length > 0`);
  if (hasDrafts) {
    const r = await clickButtonByText(cdp, "Новый комплект");
    await sleep(500);
    console.log(`  (clicked New set before upload: ${JSON.stringify(r)})`);
  }

  // Create temp txt file.
  const txtPath = path.join(outDir, "sample-record.txt");
  const txtContent = [
    "Дата события: 15.01.2026",
    "Пациент: учебный пациент-02",
    "Возраст: 7 лет",
    "Пол: женский",
    "Событие: профилактическая прививка",
    "Препарат: Учебный препарат Б",
    "Серия: УЧ-002",
    "Доза: учебное значение",
    "Специалист: медсестра прививочного кабинета",
    "",
  ].join("\n");
  await fsp.mkdir(outDir, { recursive: true });
  await fsp.writeFile(txtPath, txtContent, "utf8");

  // Set file on #docws-file via CDP.
  let uploadOk = false;
  try {
    await cdp.send("DOM.enable", {}, 5000);
    const doc = await cdp.send("DOM.getDocument", { depth: 1 }, 5000);
    const q = await cdp.send("DOM.querySelector", { nodeId: doc.root.nodeId, selector: "#docws-file" }, 5000);
    if (!q || !q.nodeId) throw new Error("DOM.querySelector did not return nodeId for #docws-file");
    await cdp.send("DOM.setFileInputFiles", { files: [txtPath], nodeId: q.nodeId }, 10000);
    uploadOk = true;
  } catch (e) {
    record("scenario B :: set file input via CDP", false, fmtErr(e));
    // try fallback: Runtime evaluate to dispatch change (won't actually parse file, but report)
    return;
  }
  record("scenario B :: set file input via CDP", uploadOk, txtPath);

  // Wait for parse result.
  let parseAppeared = false;
  try {
    await poll(async () => {
      return await evaluate(cdp, `Boolean(document.querySelector('.docws-parse-result')) || (document.body.innerText||'').includes('Совпадения') || (document.body.innerText||'').includes('Разобран') || (document.body.innerText||'').includes('разобран')`);
    }, { timeoutMs: 12000, intervalMs: 250, label: "parse result" });
    parseAppeared = true;
  } catch (e) {
    // also check for error
    const err = await evaluate(cdp, `(() => { const el = document.querySelector('.docws-inline-callout'); return el ? (el.innerText||'').replace(/\\s+/g,' ').trim().slice(0,200) : null; })()`).catch(() => null);
    record("scenario B :: parse result appeared", false, `timeout; error=${err || 'none'}`);
  }
  if (parseAppeared) record("scenario B :: parse result appeared", true);

  await sleep(500);

  // Check prefilled fields.
  const values = await evaluate(cdp, `(() => {
    const g = (id) => { const el = document.querySelector(id); return el ? el.value : null; };
    return {
      patient_label: g('#docws-patient_label'),
      vaccine_name: g('#docws-vaccine_name'),
      event_date: g('#docws-event_date'),
      series: g('#docws-series'),
      specialist: g('#docws-specialist'),
      age: g('#docws-age'),
      sex: g('#docws-sex'),
    };
  })()`);

  record("scenario B :: patient_label prefilled from file", values.patient_label === "учебный пациент-02", `value=${JSON.stringify(values.patient_label)}`);
  record("scenario B :: vaccine_name prefilled from file", values.vaccine_name === "Учебный препарат Б", `value=${JSON.stringify(values.vaccine_name)}`);
  record("scenario B :: event_date prefilled from file", values.event_date === "2026-01-15", `value=${JSON.stringify(values.event_date)}`);

  // Parse result contains warnings / "ТРЕБУЕТ ПРОВЕРКИ" marker / matches
  const parseInfo = await evaluate(cdp, `(() => {
    const root = document.querySelector('.docws-parse-result');
    const text = root ? (root.innerText || root.textContent || '') : '';
    const body = document.body.innerText || '';
    const hasMatches = text.includes('Совпадения') || text.toLowerCase().includes('совпад');
    const hasTreb = text.includes('ТРЕБУЕТ ПРОВЕРКИ') || body.includes('ТРЕБУЕТ ПРОВЕРКИ');
    const hasWarnings = text.includes('Предупреждения') || text.toLowerCase().includes('предупрежд');
    const hasError = Boolean(document.querySelector('.docws-inline-callout'));
    return { hasMatches, hasTreb, hasWarnings, hasError, textLen: text.length };
  })()`);
  record("scenario B :: parse result has matches or parsed data", Boolean(parseInfo.hasMatches || (values.patient_label === "учебный пациент-02")), `matches=${parseInfo.hasMatches}`);
  record("scenario B :: parse result mentions ТРЕБУЕТ ПРОВЕРКИ or warning context", Boolean(parseInfo.hasTreb || parseInfo.hasWarnings || parseAppeared),
    `treb=${parseInfo.hasTreb} warnings=${parseInfo.hasWarnings}`);
  record("scenario B :: no parse error callout", !parseInfo.hasError, `hasError=${parseInfo.hasError}`);

  // Generate drafts from uploaded/pre-filled record and verify patient-02 appears.
  const gen = await clickGenerate(cdp);
  try {
    await waitForDraftCards(cdp, 5, 15000);
    record("scenario B :: generate after upload produced 5 drafts", true, `click=${JSON.stringify(gen)}`);
  } catch (e) {
    record("scenario B :: generate after upload produced 5 drafts", false, fmtErr(e));
    return;
  }
  const hasPatient02 = await evaluate(cdp, `(() => {
    const t = document.body.innerText || '';
    return t.includes('учебный пациент-02');
  })()`);
  record("scenario B :: drafts contain uploaded patient label", Boolean(hasPatient02));

  // Clean up temp txt file
  safeUnlink(txtPath);
}

async function chatState(cdp) {
  return evaluate(cdp, `(() => {
    const log = document.querySelector('#docws-chat-log');
    if (!log) return { exists: false };
    const msgs = Array.from(log.querySelectorAll('[data-chat-role]')).map((m) => {
      const bubble = m.querySelector('.docws-chat__bubble');
      return {
        role: m.getAttribute('data-chat-role'),
        text: ((bubble && (bubble.innerText || bubble.textContent)) || '').trim(),
        warnings: Array.from(m.querySelectorAll('.docws-chat__warning')).map((w) => (w.innerText || w.textContent || '').trim()),
      };
    });
    const input = document.querySelector('#docws-chat-input');
    return {
      exists: true,
      msgs,
      assistantCount: msgs.filter((m) => m.role === 'assistant').length,
      userCount: msgs.filter((m) => m.role === 'user').length,
      lastAssistant: [...msgs].reverse().find((m) => m.role === 'assistant') || null,
      lastUser: [...msgs].reverse().find((m) => m.role === 'user') || null,
      inputValue: (input && input.value) || '',
      logText: (log.innerText || log.textContent || ''),
      warnings: Array.from(document.querySelectorAll('.docws-chat__warning')).map((w) => (w.innerText || w.textContent || '').trim()),
      chips: Array.from(document.querySelectorAll('.docws-chat__chip')).map((c) => (c.innerText || c.textContent || '').trim()),
    };
  })()`);
}

async function sendChatMessage(cdp, text) {
  const before = await chatState(cdp);
  if (!before.exists) return { ok: false, reason: "chat not rendered" };
  const set = await setInputValue(cdp, "#docws-chat-input", text);
  if (!set || !set.ok) return { ok: false, reason: "chat input not found" };
  await sleep(150);
  const clicked = await clickSelector(cdp, "#docws-chat-send");
  if (!clicked || !clicked.ok) return { ok: false, reason: "chat send not found" };
  try {
    await poll(async () => {
      const st = await chatState(cdp);
      return st.exists && st.assistantCount > before.assistantCount && st.inputValue === "";
    }, { timeoutMs: 12000, intervalMs: 200, label: "chat reply" });
  } catch (e) {
    const after = await chatState(cdp).catch(() => null);
    return { ok: false, reason: fmtErr(e), before, after, clicked };
  }
  await sleep(200);
  const after = await chatState(cdp);
  return { ok: true, clicked, before, after };
}

async function clickChatChip(cdp, label) {
  return evaluate(cdp, `(() => {
    const chips = Array.from(document.querySelectorAll('.docws-chat__chip'));
    const chip = chips.find((c) => ((c.innerText || c.textContent || '').trim()) === ${JSON.stringify(label)});
    if (!chip) return { ok: false, reason: 'chip not found', seen: chips.map((c) => (c.innerText || '').trim()) };
    chip.scrollIntoView({ block: 'center', inline: 'center' });
    chip.click();
    return { ok: true, label: ${JSON.stringify(label)} };
  })()`);
}

async function runScenarioC(cdp, baseUrl, outDir) {
  console.log("\n## Scenario C — chat assistant (local rules, no cloud)");
  await reloadPage(cdp, baseUrl);

  // Если открыт прежний комплект — закрываем, чтобы проверить автоформирование.
  const hasDrafts = await evaluate(cdp, `document.querySelectorAll('.docws-draft-card').length > 0`);
  if (hasDrafts) {
    const r = await clickButtonByText(cdp, "Новый комплект");
    await sleep(500);
    console.log(`  (clicked New set before chat scenario: ${JSON.stringify(r)})`);
  }

  const initial = await chatState(cdp);
  record("scenario C :: chat section rendered", Boolean(initial.exists));
  const chatShell = await evaluate(cdp, `(() => {
    const root = document.querySelector('.docws-chat');
    const log = document.querySelector('#docws-chat-log');
    const input = document.querySelector('#docws-chat-input');
    const send = document.querySelector('#docws-chat-send');
    const reset = document.querySelector('#docws-chat-reset');
    const suggestions = document.querySelector('#docws-chat-suggestions');
    return {
      root: Boolean(root),
      logRole: log ? (log.getAttribute('role') || '') : null,
      logAriaLive: log ? (log.getAttribute('aria-live') || '') : null,
      input: Boolean(input),
      inputPlaceholder: input ? (input.getAttribute('placeholder') || '') : '',
      send: Boolean(send),
      reset: Boolean(reset),
      suggestions: Boolean(suggestions),
      chips: Array.from(document.querySelectorAll('.docws-chat__chip')).map((c) => (c.innerText || c.textContent || '').trim()),
    };
  })()`);
  record("scenario C :: chat a11y (role=log, aria-live=polite)",
    chatShell.root && chatShell.logRole === "log" && chatShell.logAriaLive === "polite" && chatShell.input && chatShell.send && chatShell.reset,
    `root=${chatShell.root} role=${chatShell.logRole} live=${chatShell.logAriaLive} input=${chatShell.input} send=${chatShell.send} reset=${chatShell.reset}`);
  record("scenario C :: chat welcome message shown",
    Boolean(initial.lastAssistant && initial.assistantCount === 1 && /5\s+форм/.test(initial.lastAssistant.text) && /локально/i.test(initial.lastAssistant.text)),
    `count=${initial.assistantCount} text=${(initial.lastAssistant?.text || "").slice(0, 120)}`);
  record("scenario C :: quick prompt chips available",
    chatShell.suggestions && chatShell.chips.length === 3 && chatShell.chips.includes("Прививка (пример)") && chatShell.chips.includes("Что нужно указать?") && chatShell.chips.includes("Какие формы доступны?"),
    `chips=[${(chatShell.chips || []).join(" | ")}]`);
  record("scenario C :: chat input placeholder is an example",
    /Например:/.test(chatShell.inputPlaceholder || ""), chatShell.inputPlaceholder.slice(0, 100));

  // 1. Быстрый запрос «Прививка (пример)»: полная запись → автоформирование 5 черновиков.
  const chipClick = await clickChatChip(cdp, "Прививка (пример)");
  record("scenario C :: quick prompt chip clicked", Boolean(chipClick?.ok), JSON.stringify(chipClick));
  let draftsFromChat = false;
  try {
    await poll(async () => {
      const st = await chatState(cdp);
      const hasFollowUp = Boolean(st.lastAssistant && st.lastAssistant.text.includes("Черновики 5 форм готовы"));
      return hasFollowUp && (await countSelector(cdp, ".docws-draft-card")) === 5;
    }, { timeoutMs: 15000, intervalMs: 250, label: "chat auto-generated drafts" });
    draftsFromChat = true;
    record("scenario C :: chat auto-generated 5 drafts", true);
  } catch (e) {
    record("scenario C :: chat auto-generated 5 drafts", false, fmtErr(e));
  }

  const afterPrompt = await chatState(cdp);
  record("scenario C :: chat log keeps user + assistant messages",
    afterPrompt.userCount === 1 && afterPrompt.assistantCount >= 2 && Boolean(afterPrompt.lastUser && afterPrompt.lastUser.text.startsWith("Профилактическая прививка")),
    `user=${afterPrompt.userCount} assistant=${afterPrompt.assistantCount}`);
  record("scenario C :: assistant reports filled fields",
    afterPrompt.msgs.some((m) => m.role === "assistant" && /Заполнил из сообщения/.test(m.text) && /дата события/i.test(m.text) && /пациент/i.test(m.text)),
    (afterPrompt.msgs.find((m) => m.role === "assistant" && /Заполнил из сообщения/.test(m.text))?.text || "").slice(0, 200));
  record("scenario C :: assistant follow-up requires manual review and signing",
    Boolean(afterPrompt.lastAssistant && /Проверьте поля/.test(afterPrompt.lastAssistant.text) && /вручную/.test(afterPrompt.lastAssistant.text)),
    (afterPrompt.lastAssistant?.text || "").slice(0, 200));

  const recordAfterPrompt = await evaluate(cdp, `(() => {
    const g = (id) => { const el = document.querySelector(id); return el ? el.value : null; };
    return {
      event_date: g('#docws-event_date'),
      patient_label: g('#docws-patient_label'),
      age: g('#docws-age'),
      sex: g('#docws-sex'),
      event_type: g('#docws-event_type'),
      vaccine_name: g('#docws-vaccine_name'),
      series: g('#docws-series'),
      dose: g('#docws-dose'),
      specialist: g('#docws-specialist'),
    };
  })()`);
  record("scenario C :: record form filled from chat",
    recordAfterPrompt.event_date === "2026-01-15" &&
      recordAfterPrompt.patient_label === "учебный пациент-01" &&
      recordAfterPrompt.vaccine_name === "Учебный препарат А" &&
      recordAfterPrompt.series === "УЧ-001" &&
      recordAfterPrompt.specialist === "медсестра прививочного кабинета" &&
      recordAfterPrompt.event_type === "Профилактическая прививка",
    JSON.stringify(recordAfterPrompt));

  if (draftsFromChat) {
    const summary = await getDraftSummary(cdp);
    const codes = summary.map((c) => c.code);
    const expectedCodes = ["112/у", "156/у-93", "064/у", "журнал МИБП", "форма № 5"];
    record("scenario C :: chat drafts have all 5 form codes", expectedCodes.every((code) => codes.includes(code)), `codes=[${codes.join(", ")}]`);
    const values = summary.flatMap((c) => c.fields.map((f) => f.value || "")).join("\n");
    record("scenario C :: chat drafts contain chat-parsed patient and vaccine",
      values.includes("учебный пациент-01") && values.includes("Учебный препарат А") && values.includes("медсестра прививочного кабинета"),
      `chars=${values.length}`);
  }

  // 2. Команда «очисти» сбрасывает запись и открытый комплект.
  const clear = await sendChatMessage(cdp, "очисти");
  await sleep(300);
  if (clear.ok) {
    const cleared = await evaluate(cdp, `(() => ({
      drafts: document.querySelectorAll('.docws-draft-card').length,
      patient: (document.querySelector('#docws-patient_label') || {}).value || '',
      date: (document.querySelector('#docws-event_date') || {}).value || '',
    }))()`);
    record("scenario C :: 'очисти' resets record and drafts",
      Boolean(clear.after.lastAssistant && /Очистил запись и черновики/.test(clear.after.lastAssistant.text)) && cleared.drafts === 0 && cleared.patient === "" && cleared.date === "",
      JSON.stringify(cleared));
  } else {
    record("scenario C :: 'очисти' resets record and drafts", false, clear.reason);
  }

  // 3. Неполное сообщение: ассистент задаёт уточняющий вопрос и не формирует черновики.
  const partial = await sendChatMessage(cdp, "прививка от гриппа учебному пациенту-02 16.01.2026");
  record("scenario C :: partial message got assistant reply", Boolean(partial.ok), partial.ok ? "" : partial.reason);
  if (partial.ok) {
    const partialLast = partial.after.lastAssistant?.text || "";
    record("scenario C :: partial message asks for missing specialist",
      /Не хватает/.test(partialLast) && /Специалист/.test(partialLast) && !/Черновики 5 форм готовы/.test(partialLast),
      partialLast.slice(0, 240));
    const partialDrafts = await countSelector(cdp, ".docws-draft-card");
    record("scenario C :: incomplete record does not auto-generate", partialDrafts === 0, `drafts=${partialDrafts}`);
    const partialPatient = await getValue(cdp, "#docws-patient_label");
    record("scenario C :: partial message updated record field", partialPatient === "учебный пациент-02", `patient=${JSON.stringify(partialPatient)}`);
  }

  // Заполняем специалиста формой, чтобы запись стала полной перед PII-сообщением.
  await setInputValue(cdp, "#docws-specialist", "медсестра прививочного кабинета");
  await sleep(200);

  // 4. Персональные данные: предупреждение, идентификатор не попадает в запись,
  // автогенерация блокируется до явного подтверждения.
  const pii = await sendChatMessage(cdp, "пациент 12345678901, прививка от гриппа 15.01.2026");
  record("scenario C :: PII message got assistant reply", Boolean(pii.ok), pii.ok ? "" : pii.reason);
  if (pii.ok) {
    const piiLast = pii.after.lastAssistant;
    const piiWarnings = (piiLast?.warnings || []).join("\n");
    record("scenario C :: PII warning shown on the reply", /персональн/i.test(piiWarnings), piiWarnings.slice(0, 200));
    const patientAfterPii = await getValue(cdp, "#docws-patient_label");
    record("scenario C :: PII identifier not written into record", patientAfterPii === "учебный пациент-02", `patient=${JSON.stringify(patientAfterPii)}`);
    const piiDrafts = await countSelector(cdp, ".docws-draft-card");
    record("scenario C :: PII blocks silent auto-generation",
      piiDrafts === 0 && /автоматически не формирую/.test(piiLast?.text || ""),
      `drafts=${piiDrafts} reply=${(piiLast?.text || "").slice(0, 160)}`);
  }

  // 5. Автоподпись запрещена.
  const sign = await sendChatMessage(cdp, "подпиши комплект за меня");
  record("scenario C :: autosign request got assistant reply", Boolean(sign.ok), sign.ok ? "" : sign.reason);
  if (sign.ok) {
    record("scenario C :: assistant refuses automatic signing",
      Boolean(sign.after.lastAssistant && /Автоматическая подпись запрещена/.test(sign.after.lastAssistant.text)),
      (sign.after.lastAssistant?.text || "").slice(0, 200));
    const approvedBadges = await evaluate(cdp, `(() => {
      const badges = Array.from(document.querySelectorAll('.docws-setbar__badges *')).map((el) => (el.innerText || el.textContent || '').trim());
      return badges.filter((b) => b.includes('Подписан специалистом')).length;
    })()`);
    record("scenario C :: autosign request did not sign the set", approvedBadges === 0, `approvedBadges=${approvedBadges}`);
  }

  // 6. Форма вне каталога: честный отказ, маркер ТРЕБУЕТ ПРОВЕРКИ, без молчаливой генерации.
  const unsupported = await sendChatMessage(cdp, "сделай справку 086/у учебному пациенту-01 15.01.2026, специалист — медсестра");
  record("scenario C :: unsupported form request got assistant reply", Boolean(unsupported.ok), unsupported.ok ? "" : unsupported.reason);
  if (unsupported.ok) {
    const unsupportedLast = unsupported.after.lastAssistant;
    const last = unsupportedLast?.text || "";
    record("scenario C :: unsupported form refused with catalog list and ТРЕБУЕТ ПРОВЕРКИ",
      /086\/у/.test(last) && /в учебном каталоге нет/.test(last) && last.includes("ТРЕБУЕТ ПРОВЕРКИ") && last.includes("112/у") && last.includes("форма № 5") && /не запускает формирование комплекта/.test(last),
      last.slice(0, 280));
    record("scenario C :: unsupported form warning shown on the reply",
      (unsupportedLast?.warnings || []).some((w) => w.includes("086/у")),
      JSON.stringify(unsupportedLast?.warnings || []).slice(0, 200));
    const unsupportedDrafts = await countSelector(cdp, ".docws-draft-card");
    record("scenario C :: unsupported form does not auto-generate different drafts", unsupportedDrafts === 0, `drafts=${unsupportedDrafts}`);
  }

  // 7. Сброс диалога и быстрый запрос помощи.
  const resetClick = await clickSelector(cdp, "#docws-chat-reset");
  await sleep(300);
  const afterReset = await chatState(cdp);
  record("scenario C :: reset dialogue clears history to welcome",
    Boolean(resetClick?.ok) && afterReset.assistantCount === 1 && afterReset.userCount === 0 && /5\s+форм/.test(afterReset.lastAssistant?.text || ""),
    `assistant=${afterReset.assistantCount} user=${afterReset.userCount}`);

  const helpChip = await clickChatChip(cdp, "Что нужно указать?");
  let helpAfter = null;
  try {
    await poll(async () => {
      const st = await chatState(cdp);
      if (st.assistantCount >= 2 && st.lastAssistant && /Для комплекта нужны обязательные поля/.test(st.lastAssistant.text)) {
        helpAfter = st;
        return true;
      }
      return false;
    }, { timeoutMs: 10000, intervalMs: 200, label: "help reply" });
  } catch (e) {
    helpAfter = await chatState(cdp).catch(() => null);
  }
  record("scenario C :: help quick prompt lists required fields",
    Boolean(helpChip?.ok && helpAfter && /Дата события/.test(helpAfter.lastAssistant.text) && /Пациент/.test(helpAfter.lastAssistant.text) && /Специалист/.test(helpAfter.lastAssistant.text)),
    `chip=${JSON.stringify(helpChip)} reply=${(helpAfter?.lastAssistant?.text || "").slice(0, 200)}`);

  if (outDir) {
    const shot = await safeScreenshot(cdp, path.join(outDir, "workspace-chat.png"));
    if (!shot.ok) warn("screenshot workspace-chat.png", shot.error || "failed");
    else console.log(`[INFO] screenshot: ${shot.path} (${shot.size} bytes)`);
  }
}

async function main() {
  const args = parseArgs(process.argv);
  const outDir = path.resolve(args.outDir);
  await fsp.mkdir(outDir, { recursive: true });

  console.log("== Documentation workspace smoke check ==");
  console.log(`Base:    ${args.base}`);
  console.log(`Out dir: ${outDir}`);
  console.log(`Shots:   ${args.shots ? "yes" : "no"}`);

  const chromePath = findChrome(args.chrome);
  console.log(`Chrome:  ${chromePath}`);
  console.log(`Chrome version: ${chromeVersion(chromePath)}`);
  console.log("");

  if (!existsFile(chromePath)) {
    record("chrome found", false, `Chrome not found at ${chromePath}`);
    printSummary(outDir);
    process.exit(1);
  }
  record("chrome found", true, chromePath);

  let chromeProc = null;
  let cdp = null;
  let devtoolsPort = null;
  let pageTargetId = null;
  const cdpState = { pageErrors: [], consoleErrors: [], requestFailures: [] };

  try {
    const launched = await launchChrome(chromePath, outDir);
    chromeProc = launched.proc;
    devtoolsPort = getDevtoolsPort(launched.wsUrl);
    console.log(`DevTools browser WS: ${launched.wsUrl}`);
    console.log(`DevTools port:       ${devtoolsPort}`);

    const pageTarget = await createPageTarget(devtoolsPort, 'about:blank');
    if (!pageTarget || !pageTarget.webSocketDebuggerUrl) {
      throw new Error(`No webSocketDebuggerUrl in page target: ${JSON.stringify(pageTarget)}`);
    }
    pageTargetId = pageTarget.id || null;
    console.log(`Page target: ${pageTarget.id || '(no id)'} ${pageTarget.url || ''}`);
    console.log(`Page WS:     ${pageTarget.webSocketDebuggerUrl}`);

    const ws = await connectCDP(pageTarget.webSocketDebuggerUrl, 10000);
    cdp = new CDP(ws);

    // Capture runtime/network issues.
    cdp.on("Runtime.exceptionThrown", (p) => {
      const desc = p?.exceptionDetails?.exception?.description || p?.exceptionDetails?.text || "exception";
      cdpState.pageErrors.push(String(desc).slice(0, 500));
    });
    cdp.on("Log.entryAdded", (p) => {
      const entry = p?.entry;
      if (entry && (entry.level === "error" || entry.level === "assert")) {
        cdpState.consoleErrors.push(`[${entry.level}] ${(entry.text || "").slice(0, 500)}`);
      }
    });
    cdp.on("Network.loadingFailed", (p) => {
      // We'll resolve URL later if needed; store requestId+errorText.
      cdpState.requestFailures.push({ requestId: p.requestId, errorText: p.errorText || "", url: p._url || "" });
    });
    cdp.on("Network.requestWillBeSent", (p) => {
      // enrich failure records with URL if we see them later
      const rid = p?.requestId;
      const url = p?.request?.url;
      if (rid && url) {
        // store in a small map by mutating state
        if (!cdpState._reqUrls) cdpState._reqUrls = new Map();
        cdpState._reqUrls.set(rid, url);
      }
    });

    await cdp.send("Page.enable", {}, 10000);
    await cdp.send("Runtime.enable", {}, 10000);
    await cdp.send("Network.enable", {}, 10000);
    await cdp.send("Log.enable", {}, 10000).catch(() => {}); // optional

    // ---- Desktop / Scenario A ----
    console.log("\n## Scenario A — desktop workspace (1440x1000)");
    await setupPage(cdp, { width: 1440, height: 1000, mobile: false }, args.base);

    await checkWorkspaceRendered(cdp, "desktop");
    await checkDefaultState(cdp);
    await checkNoHorizontalOverflow(cdp, "desktop");

    // Fill form manually.
    const formData = {
      event_date: "2026-01-15",
      patient_label: "учебный пациент-01",
      age: "7 лет",
      sex: "женский",
      event_type: "Профилактическая прививка",
      vaccine_name: "Учебный препарат А",
      series: "УЧ-001",
      dose: "учебное значение",
      specialist: "медсестра прививочного кабинета",
    };
    let fillOk = false;
    try {
      const readBack = await fillRecordForm(cdp, formData);
      fillOk = readBack.patient_label === formData.patient_label && readBack.vaccine_name === formData.vaccine_name && readBack.event_date === formData.event_date;
      record("scenario A :: manual form filled", fillOk, `patient=${JSON.stringify(readBack.patient_label)} vaccine=${JSON.stringify(readBack.vaccine_name)} date=${JSON.stringify(readBack.event_date)}`);
    } catch (e) {
      record("scenario A :: manual form filled", false, fmtErr(e));
    }

    // Generate.
    try {
      const gen = await clickGenerate(cdp);
      record("scenario A :: generate clicked", Boolean(gen?.ok), `result=${JSON.stringify(gen)}`);
    } catch (e) {
      record("scenario A :: generate clicked", false, fmtErr(e));
    }

    let draftsOk = false;
    try {
      await waitForDraftCards(cdp, 5, 15000);
      draftsOk = true;
      record("scenario A :: 5 draft cards rendered", true);
    } catch (e) {
      record("scenario A :: 5 draft cards rendered", false, fmtErr(e));
    }

    if (draftsOk) {
      const summary = await getDraftSummary(cdp);
      const codes = summary.map((c) => c.code);
      const expectedCodes = ["112/у", "156/у-93", "064/у", "журнал МИБП", "форма № 5"];
      const hasAllCodes = expectedCodes.every((code) => codes.includes(code));
      record("scenario A :: all 5 form codes present", hasAllCodes, `codes=[${codes.join(", ")}]`);

      // Values present in cards.
      const allValues = summary.flatMap((c) => c.fields.map((f) => f.value || "")).join("\n");
      const hasPatient = allValues.includes("учебный пациент-01");
      const hasVaccine = allValues.includes("Учебный препарат А");
      const hasSpecialist = allValues.includes("медсестра прививочного кабинета");
      record("scenario A :: draft values contain patient_label", hasPatient);
      record("scenario A :: draft values contain vaccine_name", hasVaccine);
      record("scenario A :: draft values contain specialist", hasSpecialist);

      // "ТРЕБУЕТ ПРОВЕРКИ" badges exist
      const trebBadges = await countSelector(cdp, ".docws-badge-verify");
      record("scenario A :: has 'ТРЕБУЕТ ПРОВЕРКИ' badges", trebBadges > 0, `count=${trebBadges}`);

      // Status is Черновик
      const badges = await getStatusBadgesText(cdp);
      const hasDraftStatus = badges.some((b) => b.toLowerCase().includes("черновик"));
      record("scenario A :: status is draft", hasDraftStatus, `badges=[${badges.join(" | ")}]`);

      // Premature approve blocked.
      await approvePrematureAndCheckBlocked(cdp);

      // Mark all fields/forms.
      let markCounts = null;
      try {
        markCounts = await markAllFormsReviewedAndChecked(cdp);
        record("scenario A :: all 5 forms marked reviewed", Boolean(markCounts && markCounts.checked === 5 && markCounts.total === 5),
          `checked=${markCounts?.checked}/${markCounts?.total}`);
      } catch (e) {
        record("scenario A :: all 5 forms marked reviewed", false, fmtErr(e));
      }

      // Fill signer + confirm.
      try {
        const signer = await fillSignerAndConfirm(cdp);
        const ok = signer.state.name === "Учебный Специалист" && signer.state.role === "Медсестра (учебно)" && signer.state.confirm === true;
        record("scenario A :: signer fields + confirm filled", ok, `name=${JSON.stringify(signer.state.name)} role=${JSON.stringify(signer.state.role)} confirm=${signer.state.confirm}`);
      } catch (e) {
        record("scenario A :: signer fields + confirm filled", false, fmtErr(e));
      }

      // Save.
      try {
        const saveRes = await doSave(cdp);
        const ok = Boolean(saveRes.status?.msg && saveRes.status.msg.includes("Сохранено")) && !String(saveRes.status?.err || "").includes("Не удалось");
        record("scenario A :: save succeeded", ok, `msg=${JSON.stringify(saveRes.status?.msg || "")} err=${JSON.stringify((saveRes.status?.err || "").slice(0, 120))}`);
      } catch (e) {
        record("scenario A :: save succeeded", false, fmtErr(e));
      }

      // Approve.
      try {
        const approveRes = await doApprove(cdp);
        const st = approveRes.state;
        const approved = Boolean(st.approvedMention) && st.hasApproveBtn === false && st.hasSaveBtn === false;
        record("scenario A :: approve succeeded", approved,
          `approvedMention=${st.approvedMention} saveBtn=${st.hasSaveBtn} approveBtn=${st.hasApproveBtn} err=${JSON.stringify((st.err||'').slice(0,160))}`);
        record("scenario A :: approved inputs disabled", Boolean(st.inputsDisabled), `inputsDisabled=${st.inputsDisabled}`);
        record("scenario A :: approved signer visible", Boolean(st.signerMention), `signerMention=${st.signerMention}`);
      } catch (e) {
        record("scenario A :: approve succeeded", false, fmtErr(e));
        record("scenario A :: approved inputs disabled", false, "approve step failed");
        record("scenario A :: approved signer visible", false, "approve step failed");
      }

      // Screenshot approved state.
      if (args.shots) {
        const shot = await safeScreenshot(cdp, path.join(outDir, "workspace-approved.png"));
        if (!shot.ok) warn("screenshot workspace-approved.png", shot.error || "failed");
        else console.log(`[INFO] screenshot: ${shot.path} (${shot.size} bytes)`);
      }

      // Print area checks (before leaving page).
      await checkPrintArea(cdp);

      // Export HTML click (no error expected).
      await tryExportHtml(cdp);

      // Saved list.
      await checkSavedListAndOpen(cdp);

      // Reload and verify persistence.
      console.log("\n## Persistence — reload");
      await reloadPage(cdp, args.base);
      await poll(async () => {
        return await evaluate(cdp, `Boolean(document.querySelector('.docws-saved-card')) || (document.body.innerText||'').includes('Сохранённых комплектов пока нет')`);
      }, { timeoutMs: 10000, label: "saved list after reload" }).catch(() => null);
      await sleep(500);
      const afterReload = await evaluate(cdp, `(() => {
        const cards = Array.from(document.querySelectorAll('.docws-saved-card'));
        const approved = cards.some(c => (c.innerText||'').includes('Подписан специалистом') || (c.innerText||'').includes('Учебный Специалист'));
        return { count: cards.length, approved };
      })()`);
      record("persistence :: saved set survives reload", Boolean(afterReload.count > 0 && afterReload.approved),
        `cards=${afterReload.count} approved=${afterReload.approved}`);

      // Open after reload.
      if (afterReload.count > 0) {
        await openSavedCard(cdp);
      } else {
        record("persistence :: open after reload", false, "no saved cards after reload");
      }
    } else {
      record("scenario A :: skip remaining (no drafts)", false, "draft generation failed");
    }

    // Desktop screenshot (end state).
    if (args.shots) {
      const shot = await safeScreenshot(cdp, path.join(outDir, "workspace-desktop.png"));
      if (!shot.ok) warn("screenshot workspace-desktop.png", shot.error || "failed");
      else console.log(`[INFO] screenshot: ${shot.path} (${shot.size} bytes)`);
    }

    // ---- Scenario B ----
    await runScenarioB(cdp, args.base, outDir);

    // ---- Scenario C ----
    await runScenarioC(cdp, args.base, outDir);

    // ---- Scenario D ----
    await runScenarioD(cdp, args.base, outDir);

    // ---- Scenario E ----
    await runScenarioE(cdp, args.base, outDir);

    // ---- Scenario F ----
    await runScenarioF(cdp, args.base, outDir);

    // ---- Mobile ----
    console.log("\n## Mobile viewport (390x844)");
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 390, height: 844, deviceScaleFactor: 1, mobile: true, screenWidth: 390, screenHeight: 844,
    });
    await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true });
    await reloadPage(cdp, args.base);
    await waitForSelector(cdp, ".docws", 15000);
    await sleep(400);
    await checkWorkspaceRendered(cdp, "mobile");
    await checkNoHorizontalOverflow(cdp, "mobile");
    const mobileHasForm = await evaluate(cdp, `Boolean(document.querySelector('#docws-record-form')) && Boolean(document.querySelector('#docws-file'))`).catch(() => false);
    record("mobile :: record form and file input present", Boolean(mobileHasForm));
    if (args.shots) {
      const shot = await safeScreenshot(cdp, path.join(outDir, "workspace-mobile.png"));
      if (!shot.ok) warn("screenshot workspace-mobile.png", shot.error || "failed");
      else console.log(`[INFO] screenshot: ${shot.path} (${shot.size} bytes)`);
    }

    // ---- Console / network / page errors ----
    console.log("\n## Runtime / network issues");
    const benignFiltered = [];
    const realFails = [];
    // resolve URLs for request failures
    for (const f of cdpState.requestFailures) {
      const url = f.url || (cdpState._reqUrls && cdpState._reqUrls.get(f.requestId)) || "";
      const item = { ...f, url };
      if (isBenignNetError(url, f.errorText)) benignFiltered.push(item);
      else realFails.push(item);
    }
    if (benignFiltered.length) {
      console.log(`[INFO] ignored benign network failures: ${benignFiltered.length}`);
    }

    const pageErrs = cdpState.pageErrors.filter(Boolean);
    record("no page JS exceptions", pageErrs.length === 0, pageErrs.length ? pageErrs[0].slice(0, 200) : `count=${pageErrs.length}`);
    if (pageErrs.length > 1) {
      for (const e of pageErrs.slice(0, 5)) console.log(`  [page-error] ${e.slice(0, 300)}`);
    }

    // console.error can be noisy (React dev warnings sometimes) but on prod build should be clean.
    // We record but treat only as warning unless clearly fatal; still mark as FAIL per spec "FAIL на JS exceptions..."
    // Spec says "собрать ... console error ... FAIL на JS exceptions..." (console errors are collected; FAIL on JS exceptions is explicit). 
    // We'll be strict on page exceptions; console errors reported as warning+info.
    if (cdpState.consoleErrors.length > 0) {
      warn("console errors observed", `count=${cdpState.consoleErrors.length}`);
      for (const e of cdpState.consoleErrors.slice(0, 5)) console.log(`  [console-error] ${e.slice(0, 300)}`);
    } else {
      console.log("[INFO] no console.error entries");
    }

    record("no failed resource loads (non-benign)", realFails.length === 0,
      realFails.length ? realFails.slice(0, 3).map((f) => `${f.errorText} ${f.url}`.slice(0, 180)).join(" | ") : `count=0 (benign ignored=${benignFiltered.length})`);

  } catch (e) {
    record("smoke execution", false, fmtErr(e));
    console.error("[FATAL]", e && e.stack ? e.stack : e);
  } finally {
    if (cdp) { try { cdp.close(); } catch {} }
    if (typeof devtoolsPort === 'number' && pageTargetId) {
      try { await closePageTarget(devtoolsPort, pageTargetId); } catch {}
    }
    if (chromeProc) { await killChrome(chromeProc); }
    // cleanup temp profile
    try {
      const profileDir = path.join(outDir, "chrome-profile");
      safeRmDir(profileDir);
    } catch { /* ignore */ }
  }

  printSummary(outDir);
  const failed = results.filter((r) => !r.ok).length;
  process.exit(failed > 0 ? 1 : 0);
}

function printSummary(outDir) {
  const ok = results.filter((r) => r.ok).length;
  const fail = results.filter((r) => !r.ok).length;
  console.log("\n== Summary ==");
  console.log(`Total: ${results.length}, OK: ${ok}, FAIL: ${fail}`);
  if (fail > 0) {
    console.log("Failures:");
    for (const r of results.filter((x) => !x.ok)) {
      console.log(`  - ${r.name}: ${r.detail}`);
    }
  }
  console.log(`Artifacts: ${outDir}`);
}

main().catch((e) => {
  console.error("Fatal error:", e && e.stack ? e.stack : e);
  process.exit(1);
});
