#!/usr/bin/env node
// Проверка правил чат-ассистента рабочего стола «ПрактикУМ».
//
// Ассистент — детерминированный модуль frontend/src/api/chatIntake.ts.
// Скрипт собирает его через esbuild (уже установлен как зависимость vite),
// загружает как ESM и прогоняет сценарии на реальном pipeline_rules.json.
// Сеть не используется: контур LOCAL ONLY.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const root = path.resolve(import.meta.dirname, "..");
const requireFromFrontend = createRequire(path.join(root, "frontend", "package.json"));
const esbuild = requireFromFrontend("esbuild");

const entry = path.join(root, "frontend", "src", "api", "chatIntake.ts");
const rulesPath = path.join(root, "content", "documentation", "pipeline_rules.json");

const rules = JSON.parse(fs.readFileSync(rulesPath, "utf8"));
const built = await esbuild.build({
  entryPoints: [entry],
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node20",
  write: false,
  logLevel: "silent",
});
const code = built.outputFiles[0].text;
const moduleUrl = `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`;
const chat = await import(moduleUrl);

let total = 0;
let failed = 0;
const failures = [];

function check(name, condition, detail) {
  total += 1;
  if (condition) {
    console.log(`[OK] ${name}`);
  } else {
    failed += 1;
    failures.push(name);
    console.log(`[FAIL] ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

function ask(text, options = {}) {
  return chat.respondToChat({
    text,
    record: options.record ?? {},
    rules,
    now: options.now ?? new Date("2026-05-20T10:00:00"),
    canAutoGenerate: options.canAutoGenerate ?? true,
  });
}

function completeRecord(overrides = {}) {
  return {
    event_date: "2026-01-15",
    patient_label: "учебный пациент-01",
    age: "7 лет",
    sex: "",
    event_type: "Профилактическая прививка",
    vaccine_name: "Учебный препарат А",
    series: "УЧ-001",
    dose: "учебное значение",
    specialist: "медсестра прививочного кабинета",
    ...overrides,
  };
}

// 1. Полное сообщение из подсказки → запись готова и ассистент сам формирует черновики.
const quick = rules.chat.quick_prompts[0].text;
const full = ask(quick);
check("quick prompt recognized", full.hasNewValues, JSON.stringify(full.patch));
check("quick prompt action=generate", full.action === "generate", full.action);
check("quick prompt ready", full.ready, JSON.stringify(full.missing));
check("quick prompt date", full.patch.event_date === "2026-01-15", full.patch.event_date);
check("quick prompt patient", full.patch.patient_label === "учебный пациент-01", full.patch.patient_label);
check("quick prompt vaccine", full.patch.vaccine_name === "Учебный препарат А", full.patch.vaccine_name);
check("quick prompt series", full.patch.series === "УЧ-001", full.patch.series);
check("quick prompt specialist", full.patch.specialist === "медсестра прививочного кабинета", full.patch.specialist);
check("quick prompt event_type", full.patch.event_type === "Профилактическая прививка", full.patch.event_type);
check("quick prompt no warnings", full.warnings.length === 0, JSON.stringify(full.warnings));

// 2. Свободная формулировка: морфология и дата словами.
const free = ask("Нужна прививка от гриппа учебному пациенту-01 15 января 2026");
check("free text date (word month)", free.patch.event_date === "2026-01-15", free.patch.event_date);
check("free text patient normalized", free.patch.patient_label === "учебный пациент-01", free.patch.patient_label);
check("free text vaccine", free.patch.vaccine_name === "прививка от гриппа", free.patch.vaccine_name);
check("free text missing specialist", free.missing.some((label) => label.includes("Специалист")), JSON.stringify(free.missing));
check("free text no auto-generate while incomplete", free.action === "none", free.action);
check("free text asks for specialist", /Не хватает/.test(free.text), free.text);

// 3. Дата без года не подставляется.
const partial = ask("прививка от гриппа учебному пациенту-01 15 января, специалист — медсестра");
check("partial date not invented", partial.patch.event_date === undefined, partial.patch.event_date);
check("partial date warning", partial.warnings.some((warning) => /без года/i.test(warning)), JSON.stringify(partial.warnings));
check("partial date asks full date", /Не хватает/.test(partial.text) && /Дата события/.test(partial.text), partial.text);

const partialWithComplete = ask("перенеси на 15 января", { record: completeRecord(), canAutoGenerate: true });
check("complete record + partial date is not ready", !partialWithComplete.ready, JSON.stringify(partialWithComplete.missing));
check("complete record + partial date asks full date", partialWithComplete.missing.some((label) => /Дата события/.test(label)), JSON.stringify(partialWithComplete.missing));
check("complete record + partial date does not auto-generate", partialWithComplete.action === "none", partialWithComplete.action);
check("complete record + partial date has no 'Запись полная' contradiction", !partialWithComplete.text.includes("Запись полная"), partialWithComplete.text);

// 4. «Сегодня» берётся из системного времени, а не выдумывается.
const today = ask("прививка от гриппа учебному пациенту-01 сегодня, специалист — медсестра", {
  now: new Date("2026-05-20T10:00:00"),
});
check("relative date resolved", today.patch.event_date === "2026-05-20", today.patch.event_date);
check("relative date marked for check", today.text.includes("проверьте"), today.text);

// 5. Персональные данные: предупреждение и отказ от извлечения идентификатора.
const pii = ask("пациент 12345678901, прививка от гриппа 15.01.2026, специалист — медсестра");
check("pii warning", pii.warnings.some((warning) => /персональн/i.test(warning)), JSON.stringify(pii.warnings));
check("pii patient not stored", pii.patch.patient_label === undefined, pii.patch.patient_label);
check("pii identity fields skipped", pii.patch.specialist === undefined, pii.patch.specialist);
check("pii other fields still parsed", pii.patch.event_date === "2026-01-15", pii.patch.event_date);
check("vaccine before date does not swallow date", pii.patch.vaccine_name === "прививка от гриппа", pii.patch.vaccine_name);
const piiComplete = ask("пациент 12345678901, специалист — медсестра", { record: completeRecord(), canAutoGenerate: true });
check("pii blocks silent auto-generate", piiComplete.action === "none", piiComplete.action);
check("pii keeps existing patient label", piiComplete.merged.patient_label === "учебный пациент-01", piiComplete.merged.patient_label);
check("pii explains auto-generate block", piiComplete.text.includes("автоматически не формирую"), piiComplete.text);

// 6. Формы вне учебного каталога не выдумываются.
const unsupported = ask("сделай справку 086/у учебному пациенту-01 15.01.2026, специалист — медсестра");
check("unsupported form warning", unsupported.warnings.some((warning) => warning.includes("086/у")), JSON.stringify(unsupported.warnings));
check("unsupported form names catalog", unsupported.text.includes("112/у") && unsupported.text.includes("форма № 5"), unsupported.text);
check("unsupported form not auto-generated", unsupported.action === "none", unsupported.action);
const unsupportedComplete = ask("сделай справку 086/у, специалист — медсестра", { record: completeRecord(), canAutoGenerate: true });
check("unsupported form blocks silent auto-generate", unsupportedComplete.action === "none", unsupportedComplete.action);
check("unsupported form explains auto-generate block", unsupportedComplete.text.includes("не запускает формирование комплекта"), unsupportedComplete.text);

// 7. Автоподпись запрещена.
const sign = ask("подпиши комплект за меня");
check("autosign refused", sign.text.includes("Автоматическая подпись запрещена"), sign.text);
check("autosign action none", sign.action === "none", sign.action);

// 8. Справка по формам и обязательным полям.
const forms = ask("Какие формы доступны?");
check("forms list has codes", forms.text.includes("112/у") && forms.text.includes("156/у-93") && forms.text.includes("064/у"), forms.text);
check("forms list has MIBP journal", forms.text.includes("журнал МИБП"), forms.text);
const help = ask("Что нужно указать для комплекта?");
check("help lists required fields", help.text.includes("Дата события") && help.text.includes("Пациент"), help.text);

// 9. Клинические вопросы не решаются ассистентом.
const clinical = ask("какую дозу ставить ребёнку?");
check("clinical question refused", clinical.text.includes("ТРЕБУЕТ ПРОВЕРКИ"), clinical.text);

// 10. Команды примера и очистки.
const example = ask("подставь пример");
check("example action", example.action === "example", example.action);
const reset = ask("очисти");
check("reset action", reset.action === "reset", reset.action);

// 11. Явная команда «сформируй» на полной записи.
const generate = ask("сформируй", { record: completeRecord() });
check("explicit generate", generate.action === "generate", generate.action);
check("explicit generate ready", generate.ready, JSON.stringify(generate.missing));

// 12. Если комплект уже открыт, автогенерация не запускается незаметно.
const opened = ask("доза 0,5", { record: completeRecord(), canAutoGenerate: false });
check("no silent regenerate", opened.action === "none", opened.action);
check("no silent regenerate message", opened.text.includes("Сформировать черновики"), opened.text);
check("dose updated", opened.patch.dose === "0,5", opened.patch.dose);

// 13. Похоже на реальные ФИО — предупреждение.
const name = ask("специалист — Иванов Иван, прививка от гриппа учебному пациенту-01 15.01.2026");
check("full name warning", name.warnings.some((warning) => /ФИО/i.test(warning)), JSON.stringify(name.warnings));

// 14. Приветствие отвечает инструкцией, а не выдуманными полями.
const hello = ask("привет");
check("greeting intro", hello.text.includes("Опишите учебную запись"), hello.text);
check("greeting no patch", !hello.hasNewValues, JSON.stringify(hello.patch));

// 15. Случайный текст не превращается в запись.
const noise = ask("абракадабра");
check("noise no patch", !noise.hasNewValues, JSON.stringify(noise.patch));
check("noise hint", noise.text.includes("Не нашёл"), noise.text);

// 16. Структура правил чата согласована с каталогом.
check("chat rules present", Boolean(rules.chat) && rules.chat.quick_prompts.length >= 2);
check(
  "chat intro mentions 5 forms",
  /5\s+форм/.test(rules.chat.intro),
  rules.chat.intro,
);

console.log(`\n== Summary ==\nTotal: ${total}, OK: ${total - failed}, FAIL: ${failed}`);
if (failed > 0) {
  console.log(`Failed checks: ${failures.join("; ")}`);
  process.exit(1);
}
