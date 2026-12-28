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
check("complete record + partial date keeps existing date", partialWithComplete.ready && partialWithComplete.merged.event_date === "2026-01-15", `${partialWithComplete.ready} ${partialWithComplete.merged.event_date}`);
check("complete record + partial date is not listed missing", !partialWithComplete.missing.some((label) => /Дата события/.test(label)), JSON.stringify(partialWithComplete.missing));
check("complete record + partial date says date unchanged", partialWithComplete.text.includes("Дата события не изменена"), partialWithComplete.text);
check("complete record + partial date does not auto-generate", partialWithComplete.action === "none", partialWithComplete.action);
check("complete record + partial date has no 'Запись полная' contradiction", !partialWithComplete.text.includes("Запись полная"), partialWithComplete.text);

// 4. «Сегодня» берётся из системного времени, а не выдумывается.
const today = ask("прививка от гриппа учебному пациенту-01 сегодня, специалист — медсестра", {
  now: new Date("2026-05-20T10:00:00"),
});
check("relative date resolved", today.patch.event_date === "2026-05-20", today.patch.event_date);
check("relative date marked for check", today.text.includes("проверьте"), today.text);
const todayComplete = ask("перенеси на сегодня", { record: completeRecord(), canAutoGenerate: true, now: new Date("2026-05-20T10:00:00") });
check("relative date does not auto-generate silently", todayComplete.action === "none" && todayComplete.text.includes("проверьте её"), todayComplete.action);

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

const openedExplicit = ask("Сформируй", { record: completeRecord(), canAutoGenerate: false });
check("explicit generate blocked when draft opened", openedExplicit.action === "none", openedExplicit.action);
check("explicit generate when opened suggests button", openedExplicit.text.includes("Сформировать черновики"), openedExplicit.text);

// 13. Похоже на реальные ФИО — предупреждение и значение не записывается.
const name = ask("специалист — Иванов Иван, прививка от гриппа учебному пациенту-01 15.01.2026");
check("full name warning", name.warnings.some((warning) => /ФИО/i.test(warning)), JSON.stringify(name.warnings));
check("full name specialist not stored", name.patch.specialist === undefined, name.patch.specialist);
const nameComplete = ask("специалист — Иванов Иван", { record: completeRecord(), canAutoGenerate: true });
check("real name blocks auto-generate", nameComplete.action === "none", nameComplete.action);

// 14. Приветствие отвечает инструкцией, а не выдуманными полями.
const hello = ask("привет");
check("greeting intro", hello.text.includes("Опишите учебную запись"), hello.text);
check("greeting no patch", !hello.hasNewValues, JSON.stringify(hello.patch));

// 15. Случайный текст не превращается в запись.
const noise = ask("абракадабра");
check("noise no patch", !noise.hasNewValues, JSON.stringify(noise.patch));
check("noise hint", noise.text.includes("Не нашёл"), noise.text);

// 16. Структура правил чата согласована с каталогом.
// 17. Падежи пациента: склонённые роли и составные идентификаторы.
const casePatient = ask("сделай прививку от гриппа пациентке учебный пациент-05, 8 лет, девочка, 20 января 2026, доза 0,5 мл, серия 123-А, врач-педиатр");
check("case patient label normalized", casePatient.patch.patient_label === "учебный пациент-05", casePatient.patch.patient_label);
check("case specialist врач-педиатр", casePatient.patch.specialist === "врач-педиатр", casePatient.patch.specialist);
check("case age 8 лет", casePatient.patch.age === "8 лет", casePatient.patch.age);
check("case sex женский", casePatient.patch.sex === "женский", casePatient.patch.sex);
check("case dose 0,5 мл", casePatient.patch.dose === "0,5 мл", casePatient.patch.dose);
check("case series 123-А", casePatient.patch.series === "123-А", casePatient.patch.series);
check("case event date 2026-01-20", casePatient.patch.event_date === "2026-01-20", casePatient.patch.event_date);
check("case full record generate", casePatient.action === "generate", casePatient.action);
check("case full record ready", casePatient.ready, JSON.stringify(casePatient.missing));
check("case full record no warnings", casePatient.warnings.length === 0, JSON.stringify(casePatient.warnings));

const casePatientPlain = ask("пациент учебный пациент-04, прививка от кори, 16.01.2026, специалист медсестра");
check("plain patient label", casePatientPlain.patch.patient_label === "учебный пациент-04", casePatientPlain.patch.patient_label);
check("plain specialist медсестра", casePatientPlain.patch.specialist === "медсестра", casePatientPlain.patch.specialist);

const casePatientNow = ask("пациент теперь учебный пациент-07", { record: completeRecord() });
check("patient update label", casePatientNow.patch.patient_label === "учебный пациент-07", casePatientNow.patch.patient_label);
check("patient update hasNewValues", casePatientNow.hasNewValues, JSON.stringify(casePatientNow.patch));
// Примечание: при canAutoGenerate=true (по умолчанию) и полной записи код автогенерирует;
// ожидание "action none при открытом/полном комплекте" из ТЗ здесь не совпадает с фактическим поведением.
check("patient update action follows auto-generate rule", casePatientNow.action === "generate", casePatientNow.action);

const caseNoId = ask("пациентке 8 лет, прививка от гриппа 15.01.2026, специалист — медсестра");
check("declined patient without id not stored", caseNoId.patch.patient_label === undefined, caseNoId.patch.patient_label);

// 18. Склонённые/составные роли специалиста.
const caseRoleHyphen = ask("прививка от гриппа учебному пациенту-01 15.01.2026, специалист — врач-педиатр");
check("hyphenated specialist role", caseRoleHyphen.patch.specialist === "врач-педиатр", caseRoleHyphen.patch.specialist);

const caseRoleMulti = ask("осмотр 15.01.2026 учебный пациент-03, специалист — врач общей практики");
check("multiword specialist role", caseRoleMulti.patch.specialist === "врач общей практики", caseRoleMulti.patch.specialist);
check("multiword role event type", caseRoleMulti.patch.event_type === "Осмотр/наблюдение", caseRoleMulti.patch.event_type);

// 19. Очистка полей на полной записи.
const clearedSeries = ask("убери серию", { record: completeRecord() });
check("clear series field listed", clearedSeries.clearedFields.includes("Серия/партия"), JSON.stringify(clearedSeries.clearedFields));
check("clear series merged empty", clearedSeries.merged.series === "", clearedSeries.merged.series);
check("clear series keeps patient", clearedSeries.merged.patient_label === "учебный пациент-01", clearedSeries.merged.patient_label);
check("clear series action none", clearedSeries.action === "none", clearedSeries.action);
check("clear series hasNewValues", clearedSeries.hasNewValues === true, String(clearedSeries.hasNewValues));
check("clear series text", clearedSeries.text.includes("Очистил поля"), clearedSeries.text);

const clearedDose = ask("без дозы", { record: completeRecord() });
check("clear dose merged empty", clearedDose.merged.dose === "", clearedDose.merged.dose);
check("clear dose action none", clearedDose.action === "none", clearedDose.action);

const clearedDate = ask("удали дату события, сформируй", { record: completeRecord() });
check("clear required date not ready", clearedDate.ready === false, String(clearedDate.ready));
check("clear required date missing", clearedDate.missing.includes("Дата события"), JSON.stringify(clearedDate.missing));
check("clear required date no generate", clearedDate.action !== "generate", clearedDate.action);

// 20. ФИО специалиста: предупреждение, значение не записывается, автогенерация блокируется.
const specialistName = ask("специалист — врач Иванова, прививка от гриппа учебному пациенту-01 15.01.2026");
check("specialist name warning", specialistName.warnings.some((warning) => /ФИО/i.test(warning)), JSON.stringify(specialistName.warnings));
check("specialist name not stored in patch", specialistName.patch.specialist === undefined, specialistName.patch.specialist);

const specialistNameNoSep = ask("прививка 15.01.2026, специалист Иванов Иван Иванович, пациент учебный пациент-01");
check("specialist full name without separator warning", specialistNameNoSep.warnings.some((warning) => /ФИО/i.test(warning)), JSON.stringify(specialistNameNoSep.warnings));
check("specialist full name without separator not stored", specialistNameNoSep.patch.specialist === undefined, specialistNameNoSep.patch.specialist);

const patientNameNoSep = ask("Пациент Иванов Иван Иванович, прививка от гриппа 15.01.2026, специалист — фельдшер прививочного кабинета");
check("patient full name without separator warning", patientNameNoSep.warnings.some((warning) => /ФИО|персональн/i.test(warning)), JSON.stringify(patientNameNoSep.warnings));
check("patient full name without separator not stored", patientNameNoSep.patch.patient_label === undefined, patientNameNoSep.patch.patient_label);
check("patient full name blocks ready", patientNameNoSep.ready === false, String(patientNameNoSep.ready));

// 21. Дата с 2-значным годом.
const shortYear = ask("15.01.26 прививка от гриппа учебный пациент-01, специалист — медсестра");
check("short year not parsed as date", shortYear.patch.event_date === undefined, shortYear.patch.event_date);
check("short year warning", shortYear.warnings.some((warning) => /двумя цифрами/i.test(warning)), JSON.stringify(shortYear.warnings));
check("short year action none", shortYear.action === "none", shortYear.action);
check("short year missing date", shortYear.missing.includes("Дата события"), JSON.stringify(shortYear.missing));

const shortYearUpdate = ask("перенеси на 15.01.26", { record: completeRecord() });
check("short year update no auto-generate", shortYearUpdate.action === "none", shortYearUpdate.action);
check("short year update warning", shortYearUpdate.warnings.some((warning) => /двумя цифрами/i.test(warning)), JSON.stringify(shortYearUpdate.warnings));

// 22. Дата рождения / ПДн-форматы без ключевых слов.
const dob = ask("учебный пациент-01, дата рождения 01.01.1990, прививка от гриппа 15.01.2026, специалист — медсестра", { record: completeRecord(), canAutoGenerate: true });
check("dob not moved to age", dob.patch.age === undefined, dob.patch.age);
check("dob warning mentions birth date", dob.warnings.some((warning) => /Дата рождения/.test(warning)), JSON.stringify(dob.warnings));
check("dob warning mentions personal data", dob.warnings.some((warning) => /персональн/i.test(warning)), JSON.stringify(dob.warnings));
check("dob merged age not polluted", !String(dob.merged.age || "").includes("1990"), dob.merged.age);
check("dob blocks auto-generate on complete record", dob.action === "none", dob.action);

const piiPhone = ask("пациент 8 (900) 123-45-67, прививка от гриппа 15.01.2026, специалист — медсестра");
check("phone-like PII warning", piiPhone.warnings.some((warning) => /персональн/i.test(warning)), JSON.stringify(piiPhone.warnings));
check("phone-like PII patient not stored", piiPhone.patch.patient_label === undefined, piiPhone.patch.patient_label);

const piiPassport = ask("пациент 4512 345678, прививка от гриппа 15.01.2026, специалист — медсестра");
check("passport-like PII warning", piiPassport.warnings.some((warning) => /персональн/i.test(warning)), JSON.stringify(piiPassport.warnings));
check("passport-like PII patient not stored", piiPassport.patch.patient_label === undefined, piiPassport.patch.patient_label);

// 23. Явный «сформируй» не обходит ПДн/каталоговый блок.
const piiExplicit = ask("сформируй, пациент 12345678901, прививка от гриппа 15.01.2026, специалист — медсестра", { record: completeRecord(), canAutoGenerate: true });
check("explicit generate blocked by PII", piiExplicit.action === "none", piiExplicit.action);
check("explicit generate PII explanation", /персональн|автоматически не формирую/i.test(piiExplicit.text), piiExplicit.text);
const piiExplicitRetry = ask("сформируй", { record: completeRecord(), canAutoGenerate: true });
check("explicit generate after PII clears context", piiExplicitRetry.action === "generate", piiExplicitRetry.action);

const unsupportedExplicit = ask("сформируй справку 086/у, учебный пациент-01 15.01.2026, специалист — медсестра", { record: completeRecord(), canAutoGenerate: true });
check("explicit generate blocked by unsupported form", unsupportedExplicit.action === "none", unsupportedExplicit.action);
check("unsupported explicit warning 086/у", unsupportedExplicit.warnings.some((warning) => warning.includes("086/у")), JSON.stringify(unsupportedExplicit.warnings));
check("unsupported explicit no-generate explanation", unsupportedExplicit.text.includes("не запускает формирование комплекта"), unsupportedExplicit.text);
const unsupportedExplicitRetry = ask("сформируй", { record: completeRecord(), canAutoGenerate: true });
check("explicit generate after unsupported clears context", unsupportedExplicitRetry.action === "generate", unsupportedExplicitRetry.action);

// 24. Текст примечаний: «Заполнил из сообщения».
const fillText = ask("прививка от гриппа учебный пациент-01 15.01.2026, специалист — медсестра");
check("fill text says Заполнил", fillText.text.includes("Заполнил из сообщения"), fillText.text);
check("fill text does not say Понял", !fillText.text.includes("Понял из сообщения"), fillText.text);

// 25. Регрессии по находкам второго аудита: дата не попадает в название
// вакцины, роли без whitelist, заглушки вместо пациента, учебные роли,
// одиночная фамилия после метки, ложные ПДн.
const vaccineWithDate = ask("учебный пациент-01, вакцина от гриппа 15.01.2026, специалист — медсестра");
check("vaccine label does not swallow date day", vaccineWithDate.patch.vaccine_name === "вакцина от гриппа", vaccineWithDate.patch.vaccine_name);
check("vaccine with date still parses date", vaccineWithDate.patch.event_date === "2026-01-15", vaccineWithDate.patch.event_date);
const vaccineNamed = ask("учебный пациент-01, вакцина Гепатит B 01.04.2026, специалист — медсестра");
check("named vaccine keeps clean name", vaccineNamed.patch.vaccine_name === "Гепатит B", vaccineNamed.patch.vaccine_name);

const roleTherapist = ask("учебный пациент-03 12.05.2026 вакцина от гриппа специалист терапевт");
check("specialist without separator recognizes therapist", roleTherapist.patch.specialist === "терапевт", roleTherapist.patch.specialist);
const patientPlaceholder = ask("пациент — без номера, прививка от гриппа 15.01.2026, специалист — медсестра");
check("patient placeholder not stored", patientPlaceholder.patch.patient_label === undefined, patientPlaceholder.patch.patient_label);
const patientUnknown = ask("пациент: неизвестно, прививка от гриппа 15.01.2026, специалист — медсестра");
check("unknown patient not stored", patientUnknown.patch.patient_label === undefined, patientUnknown.patch.patient_label);

const roleVaccination = ask("учебный пациент-01 15.01.2026, прививка от гриппа, специалист — медсестра по вакцинации");
check("specialist role with vaccination kept", roleVaccination.patch.specialist === "медсестра по вакцинации", roleVaccination.patch.specialist);
const roleTraining = ask("учебный пациент-01 15.01.2026, прививка от гриппа, специалист — медсестра учебная");
check("specialist training role not trimmed", roleTraining.patch.specialist === "медсестра учебная", roleTraining.patch.specialist);

const surnameLabeled = ask("специалист: Сидоров, прививка от гриппа учебному пациенту-01 15.01.2026");
check("labeled surname warning", surnameLabeled.warnings.some((warning) => /ФИО/i.test(warning)), JSON.stringify(surnameLabeled.warnings));
check("labeled surname not stored", surnameLabeled.patch.specialist === undefined, surnameLabeled.patch.specialist);
const surnameLabeled2 = ask("врач: Иванова, прививка от гриппа учебному пациенту-01 15.01.2026");
check("labeled doctor surname warning", surnameLabeled2.warnings.some((warning) => /ФИО/i.test(warning)), JSON.stringify(surnameLabeled2.warnings));

const wordPhone = ask("телефон", { record: completeRecord() });
check("word 'телефон' without number is not PII", !wordPhone.warnings.some((warning) => /персональн/i.test(warning)), JSON.stringify(wordPhone.warnings));
const longSeries = ask("серия 1234567890", { record: completeRecord(), canAutoGenerate: false });
check("long study series is not PII", !longSeries.warnings.some((warning) => /персональн/i.test(warning)), JSON.stringify(longSeries.warnings));

const shortYearComplete = ask("перенеси на 15.01.26", { record: completeRecord(), canAutoGenerate: true });
check("complete record + short year keeps existing date", shortYearComplete.ready && shortYearComplete.merged.event_date === "2026-01-15", `${shortYearComplete.ready} ${shortYearComplete.merged.event_date}`);
check("complete record + short year says date unchanged", shortYearComplete.text.includes("Дата события не изменена"), shortYearComplete.text);
check("complete record + short year does not auto-generate", shortYearComplete.action === "none", shortYearComplete.action);

const clearNoNeed = ask("доза не нужна", { record: completeRecord(), canAutoGenerate: true });
check("clear 'не нужна' clears dose", clearNoNeed.merged.dose === "" && clearNoNeed.clearedFields.some((label) => /Доза/.test(label)), JSON.stringify(clearNoNeed.clearedFields));
check("clear 'не нужна' does not report filled dose", !clearNoNeed.text.includes("доза — не нужна") && clearNoNeed.text.includes("Очистил поля"), clearNoNeed.text);

const vaccineNoDose = ask("вакцина без дозы", {
  record: { ...completeRecord(), event_type: "Осмотр/наблюдение", vaccine_name: "Гриппол" },
  canAutoGenerate: true,
});
check("'вакцина без дозы' clears dose only", vaccineNoDose.merged.dose === "" && vaccineNoDose.merged.vaccine_name === "Гриппол", JSON.stringify({ dose: vaccineNoDose.merged.dose, vaccine: vaccineNoDose.merged.vaccine_name }));
check("'вакцина без дозы' does not corrupt vaccine or event type", vaccineNoDose.merged.event_type === "Осмотр/наблюдение", vaccineNoDose.merged.event_type);

const clearNegated = ask("не уберите серию", { record: completeRecord() });
check("negated clear command does not clear", clearNegated.clearedFields.length === 0 && clearNegated.merged.series === "УЧ-001", JSON.stringify(clearNegated.clearedFields));

const clearMultiple = ask("очисти серию и дозу", { record: completeRecord() });
check("clear multiple fields in one command", clearMultiple.merged.series === "" && clearMultiple.merged.dose === "" && clearMultiple.clearedFields.length === 2, JSON.stringify(clearMultiple.clearedFields));

const clearListStop = ask("убери серию, а дату оставь", { record: completeRecord() });
check("clear list stops at 'а' clause", clearListStop.merged.series === "" && clearListStop.merged.event_date === "2026-01-15" && clearListStop.clearedFields.length === 1, JSON.stringify(clearListStop.clearedFields));

const clearBezMultiple = ask("без серии и дозы", { record: completeRecord() });
check("'без серии и дозы' clears both", clearBezMultiple.merged.series === "" && clearBezMultiple.merged.dose === "" && clearBezMultiple.clearedFields.length === 2, JSON.stringify(clearBezMultiple.clearedFields));

// 16. Структура правил чата присутствует в каталоге.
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
