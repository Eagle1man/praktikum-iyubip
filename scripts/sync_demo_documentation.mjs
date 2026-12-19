#!/usr/bin/env node
/**
 * Генерирует frontend/src/api/generated-documentation.json из
 * content/documentation/principles.json и content/documentation/forms/*.json.
 *
 * В generated-documentation.json сохраняется payload для demo-режима
 * (VITE_DEMO_MODE=true): { overview: <principles.json>, forms: [...] }.
 * Файлы форм читаются по имени (детерминированно), порядок форм внутри
 * каждого файла сохраняется.
 *
 * Использование:
 *   node scripts/sync_demo_documentation.mjs          # перегенерировать
 *   node scripts/sync_demo_documentation.mjs --check  # проверить актуальность (exit 1 при расхождении)
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");
const DOC_DIR = path.join(ROOT, "content", "documentation");
const FORMS_DIR = path.join(DOC_DIR, "forms");
const PRINCIPLES_FILE = path.join(DOC_DIR, "principles.json");
const OUT_FILE = path.join(ROOT, "frontend", "src", "api", "generated-documentation.json");

const REQUIRED_PRINCIPLES = [
  "schema_version",
  "meta",
  "classes",
  "layers",
  "code_vs_model",
  "stack",
  "profiles",
  "priorities",
  "roadmap",
  "roles",
  "risks",
  "metrics",
  "faq",
  "pipeline",
];

const REQUIRED_META = ["title", "subtitle", "disclaimer", "source_note", "requires_verification"];

const REQUIRED_FORM_FIELDS = [
  "id",
  "code",
  "title",
  "setting",
  "document_class",
  "summary",
  "automation",
  "residual_human_work",
  "sections",
  "requires_verification",
  "source_note",
];

function fail(msg) {
  console.error(`[sync_demo_documentation] ERROR: ${msg}`);
  process.exit(1);
}

function isObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function readJsonFile(fullPath, label) {
  if (!fs.existsSync(fullPath)) {
    fail(`нет файла: ${fullPath}`);
  }
  try {
    return JSON.parse(fs.readFileSync(fullPath, "utf-8"));
  } catch (e) {
    fail(`${label}: некорректный JSON (${e.message})`);
  }
}

function validatePrinciples(data) {
  if (!isObject(data)) fail("principles.json: верхний уровень должен быть объектом.");
  for (const field of REQUIRED_PRINCIPLES) {
    if (!(field in data)) {
      fail(`principles.json: отсутствует обязательный раздел "${field}".`);
    }
  }
  if (data.schema_version !== 1) {
    fail(`principles.json: "schema_version" должен быть 1, получено: ${JSON.stringify(data.schema_version)}.`);
  }
  if (!isObject(data.meta)) fail('principles.json: "meta" должен быть объектом.');
  for (const field of REQUIRED_META) {
    if (!(field in data.meta)) {
      fail(`principles.json: meta.${field} отсутствует.`);
    }
  }
  for (const f of ["title", "subtitle", "disclaimer", "source_note"]) {
    if (typeof data.meta[f] !== "string" || !data.meta[f].trim()) {
      fail(`principles.json: meta.${f} должен быть непустой строкой.`);
    }
  }
  if (data.meta.requires_verification !== true) {
    fail("principles.json: meta.requires_verification должен быть true.");
  }
  // Полная схема проверяется backend-валидатором; здесь — базовая структура.
  for (const arrField of ["classes", "layers", "code_vs_model", "stack", "profiles", "priorities", "roadmap", "roles", "risks", "faq"]) {
    if (!Array.isArray(data[arrField])) {
      fail(`principles.json: "${arrField}" должен быть массивом.`);
    }
  }
  if (!isObject(data.metrics)) fail('principles.json: "metrics" должен быть объектом.');
  if (!Array.isArray(data.metrics.source_claims) || !Array.isArray(data.metrics.recommended)) {
    fail("principles.json: metrics.source_claims и metrics.recommended должны быть массивами.");
  }
  if (!isObject(data.pipeline)) fail('principles.json: "pipeline" должен быть объектом.');
  if (!Array.isArray(data.pipeline.record) || !Array.isArray(data.pipeline.forms)) {
    fail("principles.json: pipeline.record и pipeline.forms должны быть массивами.");
  }
}

function validateForm(form, file, index) {
  if (!isObject(form)) fail(`${file}: forms[${index}] должен быть объектом.`);
  for (const field of REQUIRED_FORM_FIELDS) {
    if (!(field in form)) {
      fail(`${file}: forms[${index}] (id=${JSON.stringify(form.id ?? "?")}) отсутствует поле "${field}".`);
    }
  }
  for (const f of ["id", "code", "title", "setting", "document_class", "summary", "source_note"]) {
    if (typeof form[f] !== "string" || !form[f].trim()) {
      fail(`${file}: forms[${index}].${f} должен быть непустой строкой.`);
    }
  }
  if (form.requires_verification !== true) {
    fail(`${file}: forms[${index}].requires_verification должен быть true (учебный контент всегда требует проверки).`);
  }
  for (const arrField of ["automation", "residual_human_work", "sections"]) {
    if (!Array.isArray(form[arrField])) {
      fail(`${file}: forms[${index}].${arrField} должен быть массивом.`);
    }
  }
  for (const [i, s] of form.sections.entries()) {
    if (!isObject(s)) fail(`${file}: forms[${index}].sections[${i}] должен быть объектом.`);
    if (typeof s.title !== "string" || !s.title.trim()) {
      fail(`${file}: forms[${index}].sections[${i}].title должен быть непустой строкой.`);
    }
    if (!Array.isArray(s.fields)) {
      fail(`${file}: forms[${index}].sections[${i}].fields должен быть массивом.`);
    }
    for (const [j, fld] of s.fields.entries()) {
      if (!isObject(fld)) fail(`${file}: forms[${index}].sections[${i}].fields[${j}] должен быть объектом.`);
      for (const k of ["field", "source", "technique", "human_role"]) {
        if (typeof fld[k] !== "string" || !fld[k].trim()) {
          fail(`${file}: forms[${index}].sections[${i}].fields[${j}].${k} должен быть непустой строкой.`);
        }
      }
    }
  }
}

function readForms() {
  if (!fs.existsSync(FORMS_DIR)) {
    fail(`нет папки: ${FORMS_DIR}`);
  }
  const files = fs
    .readdirSync(FORMS_DIR)
    .filter((f) => f.endsWith(".json"))
    .sort();

  if (files.length === 0) {
    fail(`в ${FORMS_DIR} нет JSON-файлов с формами.`);
  }

  const forms = [];
  for (const file of files) {
    const full = path.join(FORMS_DIR, file);
    let data;
    try {
      data = JSON.parse(fs.readFileSync(full, "utf-8"));
    } catch (e) {
      fail(`${file}: некорректный JSON (${e.message})`);
    }
    if (!Array.isArray(data)) {
      fail(`${file}: верхний уровень должен быть массивом форм.`);
    }
    data.forEach((form, index) => validateForm(form, file, index));
    // Порядок форм внутри файла сохраняется.
    forms.push(...data);
  }
  return { forms, files };
}

function serialize(payload) {
  return JSON.stringify(payload, null, 2) + "\n";
}

function main() {
  const checkOnly = process.argv.includes("--check");

  const overview = readJsonFile(PRINCIPLES_FILE, "principles.json");
  validatePrinciples(overview);

  const { forms, files } = readForms();

  // Уникальность id по всему каталогу.
  const ids = new Set();
  for (const form of forms) {
    if (ids.has(form.id)) fail(`дублирующийся id формы: ${form.id}`);
    ids.add(form.id);
  }

  const payload = { overview, forms };
  const next = serialize(payload);

  if (checkOnly) {
    if (!fs.existsSync(OUT_FILE)) {
      fail(`${path.relative(ROOT, OUT_FILE)} не найден. Запустите: node scripts/sync_demo_documentation.mjs`);
    }
    const current = fs.readFileSync(OUT_FILE, "utf-8");
    if (current !== next) {
      fail(
        `${path.relative(ROOT, OUT_FILE)} устарел относительно content/documentation/. ` +
          "Запустите: node scripts/sync_demo_documentation.mjs",
      );
    }
    console.log(
      `[sync_demo_documentation] OK: ${forms.length} форм из ${files.length} файлов, ` +
        `payload актуален (${path.relative(ROOT, OUT_FILE)}).`,
    );
    return;
  }

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, next, "utf-8");
  console.log(
    `[sync_demo_documentation] OK: записано ${forms.length} форм из ${files.length} файлов -> ${path.relative(
      ROOT,
      OUT_FILE,
    )}`,
  );
}

main();
