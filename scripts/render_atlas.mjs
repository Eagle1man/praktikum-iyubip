#!/usr/bin/env node
/**
 * Генератор статических SVG-превью для схем атласа (frontend/src/explain/diagrams).
 *
 * Зависимости: только esbuild из frontend/node_modules (уже есть в проекте).
 * Запуск: node scripts/render_atlas.mjs
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");
const FRONTEND = path.join(ROOT, "frontend");
const DIAGRAMS_INDEX = path.join(FRONTEND, "src", "explain", "diagrams", "index.ts");
const OUT_DIR = path.join(ROOT, "docs", "atlas-preview");

function die(msg) {
  console.error(`[render_atlas] ОШИБКА: ${msg}`);
  process.exit(1);
}

function loadEsbuild() {
  const esbuildPkg = path.join(FRONTEND, "node_modules", "esbuild");
  if (!fs.existsSync(esbuildPkg)) {
    die(
      `Не найден frontend/node_modules/esbuild. Установите зависимости фронтенда (npm ci в frontend/) или убедитесь, что esbuild доступен. Ожидался путь: ${esbuildPkg}`
    );
  }
  try {
    const require = createRequire(path.join(FRONTEND, "package.json"));
    return require("esbuild");
  } catch (err) {
    // Fallback: прямой импорт по пути к install.js/ lib — но надёжнее через require.resolve.
    try {
      const require2 = createRequire(import.meta.url);
      // Попробуем разрешить относительно frontend
      const resolved = require2.resolve("esbuild", { paths: [FRONTEND] });
      return require2(resolved);
    } catch (err2) {
      die(`Не удалось загрузить esbuild из ${esbuildPkg}: ${err2.message}`);
    }
  }
}

async function bundleDiagrams(esbuild) {
  if (!fs.existsSync(DIAGRAMS_INDEX)) {
    die(`Не найден индекс схем: ${DIAGRAMS_INDEX}`);
  }
  const result = await esbuild.build({
    entryPoints: [DIAGRAMS_INDEX],
    bundle: true,
    format: "esm",
    platform: "node",
    write: false,
    logLevel: "silent",
    // Абсолютные пути, чтобы резолв работал независимо от cwd.
    absWorkingDir: FRONTEND,
  });
  if (!result.outputFiles || result.outputFiles.length === 0) {
    die("esbuild не вернул outputFiles.");
  }
  const code = result.outputFiles[0].text;
  const tmpName = `atlas-diagrams-${process.pid}-${Date.now()}.mjs`;
  const tmpPath = path.join(os.tmpdir(), tmpName);
  fs.writeFileSync(tmpPath, code, "utf8");
  try {
    const mod = await import(pathToFileURL(tmpPath).href);
    if (!mod.DIAGRAMS || !Array.isArray(mod.DIAGRAMS)) {
      die("Собранный модуль не экспортирует DIAGRAMS (массив).");
    }
    return mod.DIAGRAMS;
  } finally {
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // не критично: temp-файл мог быть уже удалён
    }
  }
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

const TONE_FILL = {
  primary: "#2563eb",
  accent: "#d97706",
  info: "#0891b2",
  danger: "#dc2626",
  muted: "#6b7280",
  success: "#16a34a",
};

const TONE_STROKE = {
  primary: "#1d4ed8",
  accent: "#b45309",
  info: "#0e7490",
  danger: "#b91c1c",
  muted: "#4b5563",
  success: "#15803d",
};

function toneFill(tone) {
  return TONE_FILL[tone] || TONE_FILL.muted;
}
function toneStroke(tone) {
  return TONE_STROKE[tone] || TONE_STROKE.muted;
}

function wrapText(text, maxChars) {
  const words = String(text).trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const w of words) {
    const next = line ? line + " " + w : w;
    if (next.length > maxChars && line) {
      lines.push(line);
      line = w;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

function renderGrid(w, h, step) {
  const lines = [];
  for (let x = 0; x <= w; x += step) {
    lines.push(`<line x1="${x}" y1="0" x2="${x}" y2="${h}" stroke="#e5e7eb" stroke-width="1" />`);
  }
  for (let y = 0; y <= h; y += step) {
    lines.push(`<line x1="0" y1="${y}" x2="${w}" y2="${y}" stroke="#e5e7eb" stroke-width="1" />`);
  }
  // Более заметные линии каждые 200px
  for (let x = 0; x <= w; x += 200) {
    lines.push(`<line x1="${x}" y1="0" x2="${x}" y2="${h}" stroke="#d1d5db" stroke-width="1" />`);
  }
  for (let y = 0; y <= h; y += 200) {
    lines.push(`<line x1="0" y1="${y}" x2="${w}" y2="${y}" stroke="#d1d5db" stroke-width="1" />`);
  }
  return lines.join("\n    ");
}

function estimateLabelBox(label, x, y, w, h) {
  // Грубая оценка: символ ~7px шириной при 12px шрифте, высота строки 16px.
  const lines = wrapText(label, 22);
  const maxLen = Math.max(...lines.map((l) => l.length), 1);
  const boxW = Math.min(maxLen * 7 + 12, 220);
  const boxH = lines.length * 16 + 8;
  // Размещаем метку справа-сверху от точки по умолчанию; если не влезает — смещаем.
  let lx = x + 10;
  let ly = y - 10 - boxH;
  let anchor = "start";
  if (lx + boxW > w - 4) {
    lx = x - 10;
    anchor = "end";
  }
  if (ly < 4) {
    ly = y + 14;
  }
  const boxX = anchor === "end" ? lx - boxW : lx;
  return { x: lx, y: ly, anchor, boxX, boxY: ly, boxW, boxH, lines };
}

function renderDiagram(diagram) {
  const warnings = [];
  const w = Number(diagram.viewBox?.w) || 1000;
  const h = Number(diagram.viewBox?.h) || 700;
  const pad = 24;
  const headerH = 90;
  const legendH = 50;
  const stepsBlockH = Math.max(80, (diagram.steps?.length || 0) * 22 + 40);
  const totalH = h + headerH + legendH + stepsBlockH + pad * 2;
  const totalW = Math.max(w + pad * 2, 900);

  if (!diagram.viewBox || !Number.isFinite(diagram.viewBox.w) || !Number.isFinite(diagram.viewBox.h)) {
    warnings.push(`viewBox отсутствует или некорректен (использован ${w}x${h})`);
  }

  // Проверки точек
  const seenIds = new Set();
  for (const pt of diagram.points || []) {
    if (!pt || typeof pt !== "object") {
      warnings.push("в points есть не-объект");
      continue;
    }
    if (seenIds.has(pt.id)) warnings.push(`дубликат id точки: "${pt.id}"`);
    seenIds.add(pt.id);
    if (typeof pt.x !== "number" || typeof pt.y !== "number") {
      warnings.push(`точка "${pt.id}": координаты не числа`);
      continue;
    }
    if (pt.x < 0 || pt.x > w || pt.y < 0 || pt.y > h) {
      warnings.push(`точка "${pt.id}" вне viewBox: (${pt.x}, ${pt.y}) при ${w}x${h}`);
    }
    const box = estimateLabelBox(pt.short || pt.label || pt.id, pt.x, pt.y, w, h);
    if (box.boxX < 0 || box.boxY < 0 || box.boxX + box.boxW > w || box.boxY + box.boxH > h) {
      warnings.push(`выноска точки "${pt.id}" может выходить за viewBox (оценка)`);
    }
  }

  // Проверки шагов
  const pointIds = new Set((diagram.points || []).map((p) => p.id));
  for (const step of diagram.steps || []) {
    for (const ref of step.focus || []) {
      if (!pointIds.has(ref)) {
        warnings.push(`шаг "${step.id}" ссылается на несуществующую точку: "${ref}"`);
      }
    }
  }

  // Проверки слоёв
  for (const layer of diagram.layers || []) {
    if (!layer.paths || layer.paths.length === 0) {
      warnings.push(`слой "${layer.id}" пустой (нет paths)`);
    }
  }

  // Рендер слоёв
  const layerEls = [];
  for (const layer of diagram.layers || []) {
    const pathEls = [];
    for (let i = 0; i < (layer.paths || []).length; i++) {
      const p = layer.paths[i];
      if (!p || !p.d) {
        warnings.push(`слой "${layer.id}": path #${i} без d`);
        continue;
      }
      const stroke = toneStroke(p.tone || "muted");
      const fill = p.fill ? toneFill(p.tone || "muted") : "none";
      const fillOpacity = p.fill ? "0.12" : "0";
      const dash = p.dashed ? ' stroke-dasharray="8 5"' : "";
      const sw = p.width != null ? p.width : 2;
      pathEls.push(
        `<path d="${escapeXml(p.d)}" fill="${fill}" fill-opacity="${fillOpacity}" stroke="${stroke}" stroke-width="${sw}"${dash} stroke-linecap="round" stroke-linejoin="round" />`
      );
    }
    layerEls.push(
      `  <g id="layer-${escapeXml(layer.id)}" data-label="${escapeXml(layer.label || layer.id)}">\n    ${pathEls.join("\n    ")}\n  </g>`
    );
  }

  // Рендер точек
  const pointEls = [];
  for (const pt of diagram.points || []) {
    if (typeof pt.x !== "number" || typeof pt.y !== "number") continue;
    const stroke = toneStroke(pt.tone || "muted");
    const fill = toneFill(pt.tone || "muted");
    const label = pt.short || pt.label || pt.id;
    const box = estimateLabelBox(label, pt.x, pt.y, w, h);
    const anchor = box.anchor;
    // Линия-выноска от точки к метке
    const lx1 = pt.x;
    const ly1 = pt.y;
    const lx2 = anchor === "end" ? box.boxX + box.boxW : box.boxX;
    const ly2 = box.boxY + box.boxH / 2;
    const textLines = box.lines
      .map((line, idx) => {
        const ty = box.boxY + 14 + idx * 16;
        return `<text x="${escapeXml(String(box.x))}" y="${ty}" text-anchor="${anchor}" font-size="12" font-family="Arial, sans-serif" fill="#1f2937">${escapeXml(line)}</text>`;
      })
      .join("\n      ");

    pointEls.push(`  <g id="point-${escapeXml(pt.id)}" data-label="${escapeXml(pt.label || "")}">
    <line x1="${lx1}" y1="${ly1}" x2="${lx2}" y2="${ly2}" stroke="#9ca3af" stroke-width="1" stroke-dasharray="4 3" />
    <circle cx="${pt.x}" cy="${pt.y}" r="10" fill="${fill}" fill-opacity="0.18" stroke="${stroke}" stroke-width="1.5" />
    <circle cx="${pt.x}" cy="${pt.y}" r="3" fill="${stroke}" />
    ${textLines}
  </g>`);
  }

  // Легенда
  const legendItems = (diagram.legend || []).map((item, i) => {
    const x = pad + i * 180;
    const y = headerH + h + 28;
    const color = toneFill(item.tone);
    return `<g transform="translate(${x}, ${y})">
      <rect x="0" y="-10" width="14" height="14" rx="3" fill="${color}" fill-opacity="0.25" stroke="${color}" />
      <text x="20" y="2" font-size="12" font-family="Arial, sans-serif" fill="#374151">${escapeXml(item.label)}</text>
    </g>`;
  });

  // Шаги
  const stepsLines = (diagram.steps || []).map((s, i) => {
    const y = headerH + h + legendH + 24 + i * 22;
    const focus = (s.focus || []).length ? ` [${s.focus.join(", ")}]` : "";
    const line = `${i + 1}. ${s.title}${focus}`;
    return `<text x="${pad}" y="${y}" font-size="12" font-family="Arial, sans-serif" fill="#374151">${escapeXml(line)}</text>`;
  });

  const title = escapeXml(diagram.title || diagram.slug);
  const subtitle = escapeXml(diagram.subtitle || "");
  const meta = `${diagram.category || ""} · ${diagram.specialtyLabel || ""} · v${diagram.version || "?"} · ${diagram.reviewStatus || "?"}`;
  const reviewNote = escapeXml(diagram.reviewNote || "");

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Сгенерировано scripts/render_atlas.mjs. Не редактировать вручную. -->
<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${totalH}" viewBox="0 0 ${totalW} ${totalH}" role="img" aria-label="${title}">
  <defs>
    <style>
      text { font-family: Arial, "Segoe UI", sans-serif; }
    </style>
  </defs>
  <rect x="0" y="0" width="${totalW}" height="${totalH}" fill="#ffffff" />

  <!-- Заголовок -->
  <text x="${pad}" y="32" font-size="22" font-weight="700" fill="#111827">${title}</text>
  <text x="${pad}" y="54" font-size="13" fill="#4b5563">${subtitle}</text>
  <text x="${pad}" y="74" font-size="11" fill="#6b7280">${escapeXml(meta)}</text>
  <text x="${pad}" y="88" font-size="10" fill="#9a3412">${reviewNote}</text>

  <!-- Область диаграммы -->
  <g transform="translate(${pad}, ${headerH})">
    <rect x="0" y="0" width="${w}" height="${h}" fill="#fcfcfd" stroke="#d1d5db" stroke-width="1" />
    <g id="grid">
    ${renderGrid(w, h, 40)}
    </g>
    <!-- Слои -->
${layerEls.join("\n")}
    <!-- Точки / выноски -->
${pointEls.join("\n")}
    <!-- Рамка поверх -->
    <rect x="0" y="0" width="${w}" height="${h}" fill="none" stroke="#9ca3af" stroke-width="1.5" />
  </g>

  <!-- Легенда -->
  <text x="${pad}" y="${headerH + h + 16}" font-size="12" font-weight="600" fill="#374151">Легенда:</text>
  ${legendItems.join("\n  ")}

  <!-- Шаги -->
  <text x="${pad}" y="${headerH + h + legendH + 6}" font-size="12" font-weight="600" fill="#374151">Шаги:</text>
  ${stepsLines.join("\n  ")}
</svg>
`;
  return { svg, warnings, stats: { points: (diagram.points || []).length, steps: (diagram.steps || []).length, layers: (diagram.layers || []).length, w, h } };
}

function validateSvg(svg, filePath) {
  // Базовая проверка: парсится ли как XML через простой набор проверок.
  // Node не имеет встроенного DOMParser; делаем структурные проверки + пробуем через python если есть.
  const issues = [];
  if (!svg.startsWith("<?xml")) issues.push("нет XML-пролога");
  if (!svg.includes("<svg")) issues.push("нет <svg");
  if (!svg.includes("</svg>")) issues.push("нет </svg>");
  // Грубая проверка на незакрытые теги: считаем self-closing и парные.
  // Упростим: проверим базовую well-formedness через python xml.etree, если доступен.
  return issues;
}

async function validateSvgWithPython(filePath) {
  // Возвращает null если проверка не запустилась, либо строку-ошибку/ok.
  const { spawnSync } = await import("node:child_process");
  // Пытаемся python, потом py -3 (Windows launcher)
  const attempts = [
    ["python", ["-c", `import xml.etree.ElementTree as ET; ET.parse(r'''${filePath}'''); print('OK')`]],
    ["py", ["-3", "-c", `import xml.etree.ElementTree as ET; ET.parse(r'''${filePath}'''); print('OK')`]],
  ];
  for (const [cmd, args] of attempts) {
    const r = spawnSync(cmd, args, { encoding: "utf8", timeout: 10000 });
    if (r.error) continue;
    const out = (r.stdout || "").trim();
    const err = (r.stderr || "").trim();
    if (out === "OK") return { ok: true, detail: "xml.etree.ElementTree: OK" };
    if (err || out) return { ok: false, detail: (err || out).slice(0, 500) };
  }
  return null;
}

async function main() {
  const esbuild = loadEsbuild();
  console.log(`[render_atlas] esbuild: ${esbuild.version || "ok"}`);
  console.log(`[render_atlas] источник: ${DIAGRAMS_INDEX}`);

  const diagrams = await bundleDiagrams(esbuild);
  console.log(`[render_atlas] схем найдено: ${diagrams.length}`);

  fs.mkdirSync(OUT_DIR, { recursive: true });

  const report = [];
  let hadErrors = false;

  for (const diagram of diagrams) {
    const slug = diagram?.slug;
    if (!slug || typeof slug !== "string") {
      console.error("[render_atlas] Пропуск: схема без slug");
      hadErrors = true;
      continue;
    }
    const { svg, warnings, stats } = renderDiagram(diagram);
    const outPath = path.join(OUT_DIR, `${slug}.svg`);
    fs.writeFileSync(outPath, svg, "utf8");

    const basicIssues = validateSvg(svg, outPath);
    const pyCheck = await validateSvgWithPython(outPath);
    const valid = basicIssues.length === 0 && (pyCheck ? pyCheck.ok : true);

    report.push({ slug, outPath, stats, warnings, basicIssues, pyCheck, valid });
  }

  // Печать отчёта
  console.log("");
  console.log("=== Отчёт render_atlas ===");
  console.log(`Создано SVG: ${report.length}`);
  console.log(`Каталог: ${OUT_DIR}`);
  console.log("");
  for (const r of report) {
    const status = r.valid ? "OK" : "ПРОБЛЕМЫ";
    const py = r.pyCheck ? r.pyCheck.detail : "python-проверка недоступна";
    console.log(`- ${r.slug}.svg  [${status}]`);
    console.log(`    точек: ${r.stats.points}, шагов: ${r.stats.steps}, слоёв: ${r.stats.layers}, viewBox: ${r.stats.w}x${r.stats.h}`);
    console.log(`    XML: ${py}`);
    if (r.basicIssues.length) {
      for (const i of r.basicIssues) console.log(`    ! ${i}`);
    }
    if (r.warnings.length) {
      for (const w of r.warnings) console.log(`    ⚠ ${w}`);
    } else {
      console.log(`    предупреждений: нет`);
    }
  }

  const totalWarnings = report.reduce((n, r) => n + r.warnings.length + r.basicIssues.length + (r.pyCheck && !r.pyCheck.ok ? 1 : 0), 0);
  console.log("");
  console.log(`Итого предупреждений/проблем: ${totalWarnings}`);
  if (report.some((r) => !r.valid)) {
    console.log("Есть проблемы валидности SVG — см. выше.");
    process.exitCode = 2;
  }
}

main().catch((err) => {
  console.error(`[render_atlas] Фатальная ошибка: ${err?.stack || err?.message || String(err)}`);
  process.exit(1);
});
