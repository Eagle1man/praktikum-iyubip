#!/usr/bin/env node
/**
 * Проверка кодировки/повреждённого текста в исходниках.
 *
 * Сканирует frontend/src, scripts, docs (без node_modules/.venv/dist/build/.git
 * и без бинарников/сгенерированных JSON). Находит:
 * - U+FFFD (замена при битой декодировке)
 * - длинные цепочки "?" (3+ подряд) — типичный след потерянной кириллицы
 * - типичный mojibake (UTF-8, ошибочно прочитанный как Latin-1/CP1251)
 * - UTF-8 BOM в текстовых файлах
 *
 * Без зависимостей. Запуск: node scripts/check_text_encoding.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ROOTS = ["frontend/src", "scripts", "docs"].map((rel) => path.join(REPO_ROOT, rel));
const SKIP_DIRS = new Set([
  "node_modules",
  ".venv",
  "venv",
  "__pycache__",
  ".git",
  "dist",
  "build",
  ".next",
  "coverage",
]);
const TEXT_EXTS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".mjs",
  ".cjs",
  ".css",
  ".scss",
  ".html",
  ".md",
  ".txt",
  ".yml",
  ".yaml",
  ".json",
  ".ps1",
  ".py",
  ".sh",
  ".sql",
  ".xml",
  ".svg",
  ".toml",
  ".ini",
  ".cfg",
  ".env",
  ".example",
]);
const BINARY_EXTS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".ico",
  ".woff",
  ".woff2",
  ".ttf",
  ".eot",
  ".otf",
  ".map",
  ".mp4",
  ".webm",
  ".mp3",
  ".wav",
  ".pdf",
  ".zip",
  ".7z",
  ".gz",
  ".tar",
  ".bin",
  ".exe",
  ".dll",
  ".so",
  ".dylib",
]);

const SELF = path.normalize("scripts/check_text_encoding.mjs");

function isGeneratedJson(filePath) {
  const base = path.basename(filePath);
  return base.startsWith("generated-") && base.endsWith(".json");
}

function shouldSkipFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (BINARY_EXTS.has(ext)) return true;
  if (isGeneratedJson(filePath)) return true;
  // lockfiles / huge generated maps are not hand-edited text in these roots
  const base = path.basename(filePath);
  if (base === "package-lock.json") return true;
  // only scan known text extensions (or extensionless .env-like)
  if (ext === "") return base.startsWith(".env") ? false : true;
  return !TEXT_EXTS.has(ext);
}

function* walk(dir) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.name.startsWith(".git")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      yield* walk(full);
    } else if (entry.isFile()) {
      yield full;
    }
  }
}

function lineCol(text, index) {
  let line = 1;
  let col = 1;
  for (let i = 0; i < index && i < text.length; i++) {
    if (text[i] === "\n") {
      line++;
      col = 1;
    } else {
      col++;
    }
  }
  return { line, col };
}

function snippet(line) {
  const trimmed = line.trimEnd();
  return trimmed.length > 180 ? `${trimmed.slice(0, 177)}...` : trimmed;
}

function collectIssues(filePath, buf) {
  const issues = [];
  const rel = path.normalize(filePath);

  // BOM (для .ps1 в Windows PowerShell 5.1 BOM допустим — см. AGENTS.md)
  const ext = path.extname(filePath).toLowerCase();
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    if (ext !== ".ps1") {
      issues.push({ line: 1, kind: "BOM", message: "UTF-8 BOM (файл должен быть UTF-8 без BOM; исключение: .ps1)", text: "" });
    }
  }

  let text;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch (err) {
    issues.push({ line: 1, kind: "UTF8", message: `не декодируется как UTF-8: ${err.message}`, text: "" });
    return issues;
  }

  const lines = text.split(/\r?\n/);

  // U+FFFD
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].includes("\uFFFD")) {
      issues.push({ line: i + 1, kind: "U+FFFD", message: "символ замены U+FFFD (битая декодировка)", text: snippet(lines[i]) });
    }
  }

  // 3+ question marks — типичный след потери кириллицы ("???????")
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/\?{3,}/);
    if (m) {
      issues.push({ line: i + 1, kind: "QUESTION_MARKS", message: "цепочка из 3+ вопросительных знаков (возможна потерянная кириллица)", text: snippet(lines[i]) });
    }
  }

  // Mojibake: UTF-8 bytes of Cyrillic read as Latin-1/CP1252 (Ð..., Ñ...)
  // U+00D0/U+00D1 followed by U+0080-U+00BF or U+00A0-U+00FF are strong signals.
  const mojibakeDn = /[\u00D0\u00D1][\u0080-\u00BF\u00A0-\u00FF]/;
  for (let i = 0; i < lines.length; i++) {
    if (mojibakeDn.test(lines[i])) {
      issues.push({ line: i + 1, kind: "MOJIBAKE", message: "признак mojibake (Ð/Ñ-последовательность)", text: snippet(lines[i]) });
    }
  }

  // Mojibake: "Ã"/"Â" artifacts from double-encoding
  const mojibakeLatin = /\u00C3[\u0080-\u00BF]|\u00C2[\u00A0-\u00BF\u2018\u2019\u201C\u201D\u2022\u20AC\u2122]/;
  for (let i = 0; i < lines.length; i++) {
    if (mojibakeLatin.test(lines[i])) {
      issues.push({ line: i + 1, kind: "MOJIBAKE", message: "признак mojibake (Ã/Â-последовательность)", text: snippet(lines[i]) });
    }
  }

  // Mojibake: typical "Рџ" (U+0420 U+045F) / "Рѕ" (U+0420 U+0455) / "СЂ" (U+0421 U+0452) patterns
  // These are Cyrillic chars that commonly appear when UTF-8 Russian text is decoded as CP1251.
  const mojibakeCyr = /\u0420[\u045F\u045E\u0405\u0455\u0456\u0406\u0451\u00B0\u00BB\u0491\u040E]\u0421|\u0420[\u045F\u045E\u0405\u0455\u0456\u0406\u0451\u00B0\u00BB\u0491\u040E][\u0402\u045A\u0459\u0458\u201A\u045B\u045C\u045E\u045F]/;
  // Simpler strong signal: Рџ (exact)
  const mojibakeRp = /\u0420\u045f|\u0420\u0406|\u0420\u0455|\u0420\u0454|\u0420\u00B0|\u0421\u0402|\u0421\u0453|\u0421\u20AC|\u0421\u2039/;
  for (let i = 0; i < lines.length; i++) {
    if (mojibakeRp.test(lines[i])) {
      issues.push({ line: i + 1, kind: "MOJIBAKE", message: "признак mojibake (повреждённая кириллица Р/С-последовательность)", text: snippet(lines[i]) });
    }
  }

  // Avoid duplicate reports for same line+kind
  const seen = new Set();
  return issues.filter((it) => {
    const k = `${it.line}:${it.kind}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function main() {
  const roots = ROOTS.filter((r) => fs.existsSync(r));
  if (roots.length === 0) {
    console.error("check_text_encoding: не найдены каталоги для проверки (ожидались frontend/src, scripts, docs).");
    process.exit(2);
  }

  const allIssues = [];
  let filesScanned = 0;

  for (const root of roots) {
    for (const filePath of walk(root)) {
      const rel = path.normalize(path.relative(REPO_ROOT, filePath));
      if (rel === SELF) continue;
      if (shouldSkipFile(filePath)) continue;
      let buf;
      try {
        buf = fs.readFileSync(filePath);
      } catch (err) {
        allIssues.push({ file: rel, line: 0, kind: "READ", message: `не удалось прочитать: ${err.message}`, text: "" });
        continue;
      }
      filesScanned++;
      for (const issue of collectIssues(filePath, buf)) {
        allIssues.push({ file: rel, ...issue });
      }
    }
  }

  if (allIssues.length === 0) {
    console.log(`check_text_encoding: OK (файлов проверено: ${filesScanned}, маркеры не найдены)`);
    process.exit(0);
  }

  console.error(`check_text_encoding: найдено проблем: ${allIssues.length} (файлов проверено: ${filesScanned})`);
  for (const it of allIssues) {
    const loc = it.line ? `${it.file}:${it.line}` : it.file;
    console.error(`- [${it.kind}] ${loc}: ${it.message}`);
    if (it.text) console.error(`    ${it.text}`);
  }
  process.exit(1);
}

main();
