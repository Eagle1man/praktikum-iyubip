#!/usr/bin/env node
/**
 * Генерирует frontend/src/api/generated-cases.json из content/cases/*.json.
 *
 * В generated-cases.json попадает только публичная проекция кейса
 * (CasePublic): без fact_sheet, checklist, tutor_hints, red_flags,
 * requires_verification и без внутренних полей patient_card (persona).
 *
 * Использование:
 *   node scripts/sync_demo_content.mjs          # сгенерировать
 *   node scripts/sync_demo_content.mjs --check  # проверить актуальность (exit 1 при расхождении)
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");
const CASES_DIR = path.join(ROOT, "content", "cases");
const OUT_FILE = path.join(ROOT, "frontend", "src", "api", "generated-cases.json");

const REQUIRED_TOP = [
  "case_id",
  "title",
  "specialty",
  "difficulty",
  "duration_min",
  "short_description",
  "patient_card",
  "learning_goals",
  "actions",
];

const REQUIRED_PATIENT = ["name", "age", "sex", "setting", "complaint"];
const ALLOWED_PATIENT = new Set([
  "name",
  "age",
  "sex",
  "setting",
  "complaint",
  "vitals_on_arrival",
]);
const REQUIRED_ACTION = ["action_id", "label", "description"];

function fail(msg) {
  console.error(`[sync_demo_content] ERROR: ${msg}`);
  process.exit(1);
}

function isObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function readCases() {
  if (!fs.existsSync(CASES_DIR)) {
    fail(`Каталог не найден: ${CASES_DIR}`);
  }
  const files = fs
    .readdirSync(CASES_DIR)
    .filter((f) => f.endsWith(".json"))
    .sort();

  if (files.length === 0) {
    fail(`В ${CASES_DIR} нет JSON-кейсов.`);
  }

  return files.map((file) => {
    const full = path.join(CASES_DIR, file);
    let data;
    try {
      data = JSON.parse(fs.readFileSync(full, "utf-8"));
    } catch (e) {
      fail(`${file}: невалидный JSON (${e.message})`);
    }
    validateCase(data, file);
    return projectCase(data);
  });
}

function validateCase(data, file) {
  if (!isObject(data)) fail(`${file}: корень должен быть объектом.`);

  for (const field of REQUIRED_TOP) {
    if (!(field in data)) fail(`${file}: отсутствует обязательное поле "${field}".`);
  }

  if (typeof data.case_id !== "string" || !data.case_id.trim()) {
    fail(`${file}: "case_id" должен быть непустой строкой.`);
  }
  for (const f of ["title", "specialty", "difficulty", "short_description"]) {
    if (typeof data[f] !== "string" || !data[f].trim()) {
      fail(`${file}: "${f}" должен быть непустой строкой.`);
    }
  }
  if (!Number.isInteger(data.duration_min) || data.duration_min <= 0) {
    fail(`${file}: "duration_min" должен быть положительным целым числом.`);
  }

  if (!isObject(data.patient_card)) {
    fail(`${file}: "patient_card" должен быть объектом.`);
  }
  for (const f of REQUIRED_PATIENT) {
    if (!(f in data.patient_card)) {
      fail(`${file}: patient_card.${f} отсутствует.`);
    }
  }
  if (typeof data.patient_card.name !== "string" || !data.patient_card.name.trim()) {
    fail(`${file}: patient_card.name должен быть непустой строкой.`);
  }
  if (typeof data.patient_card.sex !== "string" || !data.patient_card.sex.trim()) {
    fail(`${file}: patient_card.sex должен быть непустой строкой.`);
  }
  if (typeof data.patient_card.setting !== "string" || !data.patient_card.setting.trim()) {
    fail(`${file}: patient_card.setting должен быть непустой строкой.`);
  }
  if (typeof data.patient_card.complaint !== "string" || !data.patient_card.complaint.trim()) {
    fail(`${file}: patient_card.complaint должен быть непустой строкой.`);
  }
  if (
    typeof data.patient_card.age !== "number" &&
    typeof data.patient_card.age !== "string"
  ) {
    fail(`${file}: patient_card.age должен быть числом или строкой.`);
  }
  if ("vitals_on_arrival" in data.patient_card) {
    const v = data.patient_card.vitals_on_arrival;
    if (!isObject(v)) fail(`${file}: patient_card.vitals_on_arrival должен быть объектом.`);
    for (const [k, val] of Object.entries(v)) {
      if (typeof val !== "string") {
        fail(`${file}: patient_card.vitals_on_arrival.${k} должен быть строкой.`);
      }
    }
  }

  if (!Array.isArray(data.learning_goals) || data.learning_goals.length === 0) {
    fail(`${file}: "learning_goals" должен быть непустым массивом.`);
  }
  for (const [i, g] of data.learning_goals.entries()) {
    if (typeof g !== "string" || !g.trim()) {
      fail(`${file}: learning_goals[${i}] должен быть непустой строкой.`);
    }
  }

  if (!Array.isArray(data.actions) || data.actions.length === 0) {
    fail(`${file}: "actions" должен быть непустым массивом.`);
  }
  const seen = new Set();
  for (const [i, a] of data.actions.entries()) {
    if (!isObject(a)) fail(`${file}: actions[${i}] должен быть объектом.`);
    for (const f of REQUIRED_ACTION) {
      if (typeof a[f] !== "string" || !a[f].trim()) {
        fail(`${file}: actions[${i}].${f} должен быть непустой строкой.`);
      }
    }
    if (seen.has(a.action_id)) {
      fail(`${file}: дублирующийся action_id "${a.action_id}".`);
    }
    seen.add(a.action_id);
  }
}

function projectCase(data) {
  // Только публичная проекция (CasePublic). Никаких скрытых полей.
  const vitals = isObject(data.patient_card.vitals_on_arrival)
    ? Object.fromEntries(
        Object.entries(data.patient_card.vitals_on_arrival).map(([k, v]) => [k, String(v)]),
      )
    : {};

  // Явно берём только разрешённые поля patient_card (отсекаем persona и пр.).
  const patient_card = {
    name: data.patient_card.name,
    age: data.patient_card.age,
    sex: data.patient_card.sex,
    setting: data.patient_card.setting,
    complaint: data.patient_card.complaint,
    vitals_on_arrival: vitals,
  };

  // Защита от случайной утечки: убеждаемся, что не тащим лишнее.
  for (const key of Object.keys(data.patient_card)) {
    if (!ALLOWED_PATIENT.has(key)) {
      // Не ошибка: просто не включаем (persona и т.п. остаются только в каноне).
    }
  }

  return {
    case_id: data.case_id,
    title: data.title,
    specialty: data.specialty,
    difficulty: data.difficulty,
    duration_min: data.duration_min,
    short_description: data.short_description,
    patient_card,
    learning_goals: data.learning_goals.map((g) => String(g)),
    actions: data.actions.map((a) => ({
      action_id: a.action_id,
      label: a.label,
      description: a.description,
    })),
  };
}

function serialize(cases) {
  return JSON.stringify(cases, null, 2) + "\n";
}

function main() {
  const checkOnly = process.argv.includes("--check");
  const cases = readCases();

  // Проверка на дубли case_id
  const ids = new Set();
  for (const c of cases) {
    if (ids.has(c.case_id)) fail(`Дублирующийся case_id: ${c.case_id}`);
    ids.add(c.case_id);
  }

  const next = serialize(cases);

  if (checkOnly) {
    if (!fs.existsSync(OUT_FILE)) {
      console.error(`[sync_demo_content] MISMATCH: файл не найден: ${OUT_FILE}`);
      process.exit(1);
    }
    const current = fs.readFileSync(OUT_FILE, "utf-8");
    if (current !== next) {
      console.error("[sync_demo_content] MISMATCH: generated-cases.json устарел.");
      console.error("  Запустите: node scripts/sync_demo_content.mjs");
      process.exit(1);
    }
    console.log(`[sync_demo_content] OK: ${cases.length} кейсов актуальны (${[...ids].join(", ")}).`);
    return;
  }

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, next, "utf-8");
  console.log(`[sync_demo_content] Сгенерировано: ${OUT_FILE}`);
  console.log(`[sync_demo_content] Кейсов: ${cases.length}`);
  for (const c of cases) {
    console.log(`  - ${c.case_id} (${c.title})`);
  }
}

main();
