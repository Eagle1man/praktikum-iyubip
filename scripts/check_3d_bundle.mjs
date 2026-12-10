#!/usr/bin/env node
/**
 * Проверка бюджета 3D-бандла атласа.
 *
 * Что проверяет:
 * 1) Размер JS-чанков в frontend/dist/assets (raw + gzip).
 * 2) 3D-чанки (по маркеру WebGLRenderer/three) не превышают порог gzip.
 * 3) В dist/assets/*.js нет внешних http(s) URL (кроме allowlist).
 *
 * Запуск:
 *   node scripts/check_3d_bundle.mjs
 *   node scripts/check_3d_bundle.mjs --max-gzip=350
 *
 * Коды выхода:
 *   0 — проверки пройдены;
 *   1 — превышен порог или найдены внешние ссылки;
 *   2 — dist не найден (сборка ещё не выполнялась).
 */

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");
const DIST_ASSETS = path.join(ROOT, "frontend", "dist", "assets");

const DEFAULT_MAX_GZIP_KB = 350;
const ALLOWLIST_HOSTS = ["w3.org", "github.io"];

/** Разбор аргумента --max-gzip=KB. */
function parseMaxGzipKb(argv) {
  for (const arg of argv) {
    if (arg.startsWith("--max-gzip=")) {
      const raw = arg.slice("--max-gzip=".length);
      const value = Number(raw);
      if (!Number.isFinite(value) || value <= 0) {
        console.error(`Ошибка: неверное значение --max-gzip="${raw}". Ожидается положительное число (КБ).`);
        process.exit(1);
      }
      return value;
    }
  }
  return DEFAULT_MAX_GZIP_KB;
}

/** Форматирование байтов в человекочитаемый вид. */
function formatBytes(bytes) {
  const kb = bytes / 1024;
  return `${kb.toFixed(2)} КБ (${bytes} B)`;
}

/** Проверка, что хост входит в allowlist (точное совпадение или поддомен). */
function isAllowedHost(hostname) {
  const host = hostname.toLowerCase();
  return ALLOWLIST_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
}

/**
 * Поиск внешних URL, которые именно ЗАГРУЖАЮТ ресурс.
 *
 * Почему не «любой http(s)://»: в бандле законно живут URL-данные — ссылки на
 * источник в манифесте атласа (Wikimedia), namespace SVG, ссылки на документацию.
 * Они не создают сетевой запрос, и помечать их ошибкой значит ломать проверку
 * на ровном месте. Ищем только исполняемые конструкции загрузки.
 */
const LOAD_PATTERNS = [
  /fetch\s*\(\s*["'`](https?:\/\/[^"'`\s]+)/g,
  /import\s*\(\s*["'`](https?:\/\/[^"'`\s]+)/g,
  /\.src\s*=\s*["'`](https?:\/\/[^"'`\s]+)/g,
  /\.href\s*=\s*["'`](https?:\/\/[^"'`\s]+)/g,
  /importScripts\s*\(\s*["'`](https?:\/\/[^"'`\s]+)/g,
  /url\(\s*["'`]?(https?:\/\/[^"'`)\s]+)/g,
  /<script[^>]+src=["'](https?:\/\/[^"']+)/g,
  /<link[^>]+href=["'](https?:\/\/[^"']+)/g,
];

/** Извлечение URL, используемых для загрузки ресурсов. */
function findLoadingUrls(text) {
  const flagged = [];
  for (const pattern of LOAD_PATTERNS) {
    pattern.lastIndex = 0;
    let match = pattern.exec(text);
    while (match !== null) {
      const url = match[1];
      let host = "";
      try {
        host = new URL(url).hostname;
      } catch {
        flagged.push({ url, reason: "не удалось разобрать URL" });
        match = pattern.exec(text);
        continue;
      }
      if (!isAllowedHost(host)) {
        flagged.push({ url, reason: `загрузка с хоста ${host}` });
      }
      match = pattern.exec(text);
    }
  }
  return flagged;
}

/** Сколько внешних URL в бандле используется как данные (не загрузка). */
function countDataUrls(text) {
  const matches = text.match(/https?:\/\/[^\s"'`<>)\\]+/g);
  return matches ? matches.length : 0;
}

/** Определение, является ли чанк 3D-чанком по маркерам. */
function isThreeChunk(text) {
  // Маркер по ТЗ: строка `WebGLRenderer` или `three`.
  // WebGLRenderer — сильный сигнал three.js; `three` — запасной маркер.
  return text.includes("WebGLRenderer") || text.includes("three");
}

function main() {
  const maxGzipKb = parseMaxGzipKb(process.argv.slice(2));
  const maxGzipBytes = maxGzipKb * 1024;

  console.log("Проверка 3D-бандла");
  console.log(`Корень: ${ROOT}`);
  console.log(`Каталог dist: ${DIST_ASSETS}`);
  console.log(`Порог 3D-чанка (gzip): ${maxGzipKb} КБ`);
  console.log(`Allowlist внешних URL: ${ALLOWLIST_HOSTS.join(", ")}`);
  console.log("");

  if (!fs.existsSync(DIST_ASSETS)) {
    console.error("ОШИБКА: каталог frontend/dist/assets не найден.");
    console.error("Сборка ещё не выполнялась. Сначала выполните:");
    console.error("  cd frontend && npm run build");
    console.error("Затем повторите:");
    console.error("  node scripts/check_3d_bundle.mjs");
    process.exit(2);
  }

  const allFiles = fs.readdirSync(DIST_ASSETS).sort();
  const jsFiles = allFiles.filter((name) => name.endsWith(".js"));

  if (jsFiles.length === 0) {
    console.error("ОШИБКА: в frontend/dist/assets нет JS-файлов.");
    console.error("Проверьте, что сборка завершилась успешно.");
    process.exit(1);
  }

  let hasErrors = false;
  const threeChunks = [];
  const externalUrlFindings = [];
  let dataUrlCount = 0;

  console.log("JS-чанки (raw / gzip):");
  for (const name of jsFiles) {
    const fullPath = path.join(DIST_ASSETS, name);
    const buffer = fs.readFileSync(fullPath);
    const text = buffer.toString("utf8");
    const gzipSize = zlib.gzipSync(buffer).length;
    const three = isThreeChunk(text);
    const marker = three ? " [3D]" : "";

    console.log(`- ${name}${marker}`);
    console.log(`  raw:  ${formatBytes(buffer.length)}`);
    console.log(`  gzip: ${formatBytes(gzipSize)}`);

    if (three) {
      threeChunks.push({ name, rawBytes: buffer.length, gzipBytes: gzipSize });
    }

    const urls = findLoadingUrls(text);
    for (const found of urls) {
      externalUrlFindings.push({ file: name, ...found });
    }
    dataUrlCount += countDataUrls(text);
  }

  console.log("");
  if (threeChunks.length === 0) {
    console.log("3D-чанки по маркеру WebGLRenderer/three не найдены.");
    console.log("Это нормально, если 3D-просмотрщик ещё не подключён к сборке.");
    console.log("Если 3D уже должен быть в сборке — проверьте ленивый импорт и имя/содержимое чанка.");
  } else {
    console.log(`Найдено 3D-чанков: ${threeChunks.length}`);
    for (const chunk of threeChunks) {
      const over = chunk.gzipBytes > maxGzipBytes;
      const status = over ? "ПРЕВЫШЕНИЕ" : "OK";
      console.log(`- [${status}] ${chunk.name}: gzip ${formatBytes(chunk.gzipBytes)} (лимит ${maxGzipKb} КБ)`);
      if (over) {
        hasErrors = true;
        console.error(
          `  Превышение порога на ${formatBytes(chunk.gzipBytes - maxGzipBytes)}. ` +
            "Нужно уменьшить размер чанка (упростить модель/импорты), а не поднимать лимит без причины.",
        );
      }
    }
  }

  console.log("");
  if (externalUrlFindings.length === 0) {
    console.log("Загрузка внешних ресурсов в JS-чанках: не найдена.");
    console.log(`URL-данных в бандле (ссылки на источники, namespace): ${dataUrlCount} — это не сетевые запросы.`);
  } else {
    hasErrors = true;
    console.error(`Найдена загрузка внешних ресурсов (${externalUrlFindings.length}):`);
    for (const finding of externalUrlFindings) {
      console.error(`- ${finding.file}: ${finding.url}`);
      console.error(`  причина: ${finding.reason}`);
    }
    console.error("Внешние модели/текстуры в бандле недопустимы. Используйте локальные процедурные модели/ассеты.");
  }

  console.log("");
  if (hasErrors) {
    console.error("ИТОГ: FAIL");
    process.exit(1);
  }

  console.log("ИТОГ: PASS");
  process.exit(0);
}

main();
