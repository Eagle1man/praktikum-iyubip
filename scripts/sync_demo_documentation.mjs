#!/usr/bin/env node
/**
 * Синхронизация frontend/src/api/generated-documentation.json из
 * content/documentation/principles.json и content/documentation/forms/*.json.
 *
 * В generated-documentation.json собирается payload для demo-режима
 * (VITE_DEMO_MODE=true): { overview: <principles.json>, forms: [...] }.
 * Формы идут в одном (детерминированном), поэтому один и тот же
 * контент даёт одинаковый результат.
 *
 * Также синхронизируется content/documentation/pipeline_rules.json ->
 * frontend/src/api/generated-pipeline-rules.json (единый источник правил
 * конструктора документов для фронтенд-движка).
 *
 * Использование:
 *   node scripts/sync_demo_documentation.mjs          # перегенерировать
 *   node scripts/sync_demo_documentation.mjs --check  # проверить синхронность (exit 1 при рассинхроне)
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
const PIPELINE_RULES_FILE = path.join(DOC_DIR, "pipeline_rules.json");
const PIPELINE_RULES_OUT_FILE = path.join(
  ROOT,
  "frontend",
  "src",
  "api",
  "generated-pipeline-rules.json",
);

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
    fail(`Нет файла: ${fullPath}`);
  }
  try {
    return JSON.parse(fs.readFileSync(fullPath, "utf-8"));
  } catch (e) {
    fail(`${label}: невалидный JSON (${e.message})`);
  }
}

function validatePrinciples(data) {
  if (!isObject(data)) fail("principles.json: корневое значение должно быть объектом.");
  for (const field of REQUIRED_PRINCIPLES) {
    if (!(field in data)) {
      fail(`principles.json: отсутствует обязательное поле "${field}".`);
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
  // Состав полей проверяется backend-валидатором; здесь — базовая структура.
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
    fail(`${file}: forms[${index}].requires_verification должен быть true (любая форма требует проверки).`);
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
    fail(`Нет папки: ${FORMS_DIR}`);
  }
  const files = fs
    .readdirSync(FORMS_DIR)
    .filter((f) => f.endsWith(".json"))
    .sort();

  if (files.length === 0) {
    fail(`В ${FORMS_DIR} нет JSON-файлов с формами.`);
  }

  const forms = [];
  for (const file of files) {
    const full = path.join(FORMS_DIR, file);
    let data;
    try {
      data = JSON.parse(fs.readFileSync(full, "utf-8"));
    } catch (e) {
      fail(`${file}: невалидный JSON (${e.message})`);
    }
    if (!Array.isArray(data)) {
      fail(`${file}: корневое значение должно быть массивом форм.`);
    }
    data.forEach((form, index) => validateForm(form, file, index));
    // Сохраняем все формы после валидации.
    forms.push(...data);
  }
  return { forms, files };
}

function validatePipelineRules(data) {
  if (!isObject(data)) fail("pipeline_rules.json: корневое значение должно быть объектом.");
  if (data.schema_version !== 1) {
    fail(`pipeline_rules.json: "schema_version" должен быть 1, получено: ${JSON.stringify(data.schema_version)}.`);
  }
  if (typeof data.disclaimer !== "string" || !data.disclaimer.trim()) {
    fail("pipeline_rules.json: disclaimer должен быть непустой строкой.");
  }
  if (!isObject(data.limits)) fail("pipeline_rules.json: limits должен быть объектом.");
  if (typeof data.limits.max_source_chars !== "number" || !Number.isFinite(data.limits.max_source_chars)) {
    fail("pipeline_rules.json: limits.max_source_chars должен быть числом.");
  }
  if (typeof data.limits.max_upload_bytes !== "number" || !Number.isFinite(data.limits.max_upload_bytes)) {
    fail("pipeline_rules.json: limits.max_upload_bytes должен быть числом.");
  }

  if (!Array.isArray(data.record_fields)) {
    fail("pipeline_rules.json: record_fields должен быть массивом.");
  }
  const recordKeys = new Set();
  for (const [index, field] of data.record_fields.entries()) {
    if (!isObject(field)) fail(`pipeline_rules.json: record_fields[${index}] должен быть объектом.`);
    for (const key of ["key", "label", "type"]) {
      if (typeof field[key] !== "string" || !field[key].trim()) {
        fail(`pipeline_rules.json: record_fields[${index}].${key} должен быть непустой строкой.`);
      }
    }
    if (recordKeys.has(field.key)) {
      fail(`pipeline_rules.json: дублирующийся record_fields.key: ${field.key}`);
    }
    recordKeys.add(field.key);
  }

  if (!Array.isArray(data.templates)) {
    fail("pipeline_rules.json: templates должен быть массивом.");
  }
  if (data.templates.length !== 5) {
    fail(`pipeline_rules.json: templates должен содержать ровно 5 объектов, получено: ${data.templates.length}.`);
  }
  const templateIds = new Set();
  for (const [index, template] of data.templates.entries()) {
    if (!isObject(template)) fail(`pipeline_rules.json: templates[${index}] должен быть объектом.`);
    for (const key of ["id", "code", "title", "note"]) {
      if (typeof template[key] !== "string" || !template[key].trim()) {
        fail(`pipeline_rules.json: templates[${index}].${key} должен быть непустой строкой.`);
      }
    }
    if (templateIds.has(template.id)) {
      fail(`pipeline_rules.json: дублирующийся templates.id: ${template.id}`);
    }
    templateIds.add(template.id);
    if (!Array.isArray(template.fields)) {
      fail(`pipeline_rules.json: templates[${index}].fields должен быть массивом.`);
    }
  }
}

// Git на Windows может конвертировать LF<->CRLF при checkout (core.autocrlf),
// из-за чего побайтовое сравнение ломается при идентичном JSON-содержимом.
function normalizeNewlines(text) {
  return text.replace(/\r\n/g, "\n");
}

function serialize(payload) {
  return JSON.stringify(payload, null, 2) + "\n";
}

function main() {
  const checkOnly = process.argv.includes("--check");

  const overview = readJsonFile(PRINCIPLES_FILE, "principles.json");
  validatePrinciples(overview);
  const { forms, files } = readForms();

  // Уникальность id по всему набору.
  const ids = new Set();
  for (const form of forms) {
    if (ids.has(form.id)) fail(`Дублирующийся id формы: ${form.id}`);
    ids.add(form.id);
  }

  const documentationPayload = { overview, forms };
  const documentationNext = serialize(documentationPayload);

  const pipelineRules = readJsonFile(PIPELINE_RULES_FILE, "pipeline_rules.json");
  validatePipelineRules(pipelineRules);
  const pipelineRulesNext = serialize(pipelineRules);

  if (checkOnly) {
    if (!fs.existsSync(OUT_FILE)) {
      fail(`${path.relative(ROOT, OUT_FILE)} не найден. Запустить: node scripts/sync_demo_documentation.mjs`);
    }
    const current = normalizeNewlines(fs.readFileSync(OUT_FILE, "utf-8"));
    if (current !== documentationNext) {
      fail(
        `${path.relative(ROOT, OUT_FILE)} расходится с content/documentation/. ` +
          "Запустить: node scripts/sync_demo_documentation.mjs",
      );
    }

    if (!fs.existsSync(PIPELINE_RULES_OUT_FILE)) {
      fail(`${path.relative(ROOT, PIPELINE_RULES_OUT_FILE)} не найден. Запустить: node scripts/sync_demo_documentation.mjs`);
    }
    const pipelineCurrent = normalizeNewlines(fs.readFileSync(PIPELINE_RULES_OUT_FILE, "utf-8"));
    if (pipelineCurrent !== pipelineRulesNext) {
      fail(
        `${path.relative(ROOT, PIPELINE_RULES_OUT_FILE)} расходится с content/documentation/pipeline_rules.json. ` +
          "Запустить: node scripts/sync_demo_documentation.mjs",
      );
    }

    console.log(
      `[sync_demo_documentation] OK: ${forms.length} форм из ${files.length} файлов, ` +
        `payload синхронен (${path.relative(ROOT, OUT_FILE)}), ` +
        `pipeline rules синхронен (${path.relative(ROOT, PIPELINE_RULES_OUT_FILE)}).`,
    );
    return;
  }

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, documentationNext, "utf-8");
  fs.writeFileSync(PIPELINE_RULES_OUT_FILE, pipelineRulesNext, "utf-8");
  console.log(
    `[sync_demo_documentation] OK: записано ${forms.length} форм из ${files.length} файлов -> ${path.relative(
      ROOT,
      OUT_FILE,
    )}; pipeline rules -> ${path.relative(ROOT, PIPELINE_RULES_OUT_FILE)}`,
  );
}

main();
