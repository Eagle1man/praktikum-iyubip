#!/usr/bin/env node
// Самостоятельная проверка чистых guard/provenance-хелперов рабочего пространства документов.
// Без Chrome/сервера/сети: бандлим TS через локальный esbuild из frontend/node_modules и импортируем как ESM.
import path from "node:path";
import { createRequire } from "node:module";

const root = path.resolve(import.meta.dirname, "..");
const requireFromFrontend = createRequire(path.join(root, "frontend", "package.json"));
const esbuild = requireFromFrontend("esbuild");

const entry = path.join(root, "frontend", "src", "pages", "documentWorkspaceGuards.ts");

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
const guards = await import(moduleUrl);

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

function sameSource(actual, expected) {
  return (
    actual &&
    actual.kind === expected.kind &&
    actual.filename === expected.filename &&
    actual.text === expected.text
  );
}

// --- RequestGuard (latest-wins) ---
const g1 = guards.createRequestGuard();
const t1 = g1.begin();
check("guard: first begin returns 1", t1 === 1, String(t1));

const t2 = g1.begin();
check("guard: second begin returns next token", t2 === 2, String(t2));
check("guard: first token is stale after second begin", g1.isLatest(t1) === false, `t1=${t1} latest=${g1.isLatest(t1)}`);
check("guard: latest token is current", g1.isLatest(t2) === true, `t2=${t2} latest=${g1.isLatest(t2)}`);

const g2 = guards.createRequestGuard();
const other = g2.begin();
check("guard: independent instance starts at 1", other === 1, String(other));
check("guard: independent instances do not affect each other", g1.isLatest(t2) === true && g2.isLatest(other) === true, `g1.latest=${g1.isLatest(t2)} g2.latest=${g2.isLatest(other)}`);
check("guard: foreign token value is not latest in other guard", g1.isLatest(other) === false, `g1.isLatest(${other})=${g1.isLatest(other)} counter expects ${t2}`);

g1.invalidate();
check("guard: invalidate makes previous token stale", g1.isLatest(t2) === false, `t2 latest after invalidate=${g1.isLatest(t2)}`);
check("guard: invalidate does not affect other instance", g2.isLatest(other) === true, `g2.latest=${g2.isLatest(other)}`);
const t3 = g1.begin();
check("guard: begin after invalidate returns fresh token", t3 > t2, `t2=${t2} t3=${t3}`);
check("guard: fresh token after invalidate is latest", g1.isLatest(t3) === true, `t3 latest=${g1.isLatest(t3)}`);
check("guard: token before invalidate still stale after new begin", g1.isLatest(t2) === false, `t2 latest=${g1.isLatest(t2)}`);

check("guard: isLatest(0) is false", g1.isLatest(0) === false, String(g1.isLatest(0)));
check("guard: isLatest(-1) is false", g1.isLatest(-1) === false, String(g1.isLatest(-1)));
check("guard: isLatest(non-existent future token) is false", g1.isLatest(999999) === false, String(g1.isLatest(999999)));

// --- Provenance / GenerationSource ---
const manual = { kind: "manual", filename: null, text: null };
check("MANUAL_GENERATION_SOURCE is manual/null/null", sameSource(guards.MANUAL_GENERATION_SOURCE, manual), JSON.stringify(guards.MANUAL_GENERATION_SOURCE));

const opened = guards.sourceAfterOpenSet();
check("sourceAfterOpenSet returns manual/null/null", sameSource(opened, manual), JSON.stringify(opened));
check("sourceAfterOpenSet returns a new object (not MANUAL_GENERATION_SOURCE)", opened !== guards.MANUAL_GENERATION_SOURCE, "same reference");
opened.kind = "upload";
opened.filename = "mutated.txt";
opened.text = "mutated";
check("MANUAL_GENERATION_SOURCE is not mutated by consumer", sameSource(guards.MANUAL_GENERATION_SOURCE, manual), JSON.stringify(guards.MANUAL_GENERATION_SOURCE));

const opened2 = guards.sourceAfterOpenSet();
check("sourceAfterOpenSet returns fresh object each time", opened2 !== opened, "same reference");

const uploaded = guards.sourceAfterFileUpload("report.pdf", "extracted text");
check("sourceAfterFileUpload with filename+text returns upload", sameSource(uploaded, { kind: "upload", filename: "report.pdf", text: "extracted text" }), JSON.stringify(uploaded));

const uploadedNullText = guards.sourceAfterFileUpload("scan.png", null);
check("sourceAfterFileUpload allows null text", sameSource(uploadedNullText, { kind: "upload", filename: "scan.png", text: null }), JSON.stringify(uploadedNullText));

const uploadedEmptyName = guards.sourceAfterFileUpload("", "text");
check("sourceAfterFileUpload with empty filename falls back to manual", sameSource(uploadedEmptyName, manual), JSON.stringify(uploadedEmptyName));

const uploadedWhitespace = guards.sourceAfterFileUpload("   ", "text");
check("sourceAfterFileUpload with whitespace filename falls back to manual", sameSource(uploadedWhitespace, manual), JSON.stringify(uploadedWhitespace));

const uploadedNullName = guards.sourceAfterFileUpload(null, "text");
check("sourceAfterFileUpload with null filename falls back to manual", sameSource(uploadedNullName, manual), JSON.stringify(uploadedNullName));

const normManual = guards.normaliseGenerationSource({ kind: "manual", filename: "x", text: "y" });
check("normaliseGenerationSource manual becomes manual/null/null", sameSource(normManual, manual), JSON.stringify(normManual));

const normUpload = guards.normaliseGenerationSource({ kind: "upload", filename: "a.docx", text: "hello" });
check("normaliseGenerationSource valid upload preserves data", sameSource(normUpload, { kind: "upload", filename: "a.docx", text: "hello" }), JSON.stringify(normUpload));

const normUploadNoName = guards.normaliseGenerationSource({ kind: "upload", filename: null, text: "hello" });
check("normaliseGenerationSource upload without filename falls back to manual", sameSource(normUploadNoName, manual), JSON.stringify(normUploadNoName));

const normUploadEmpty = guards.normaliseGenerationSource({ kind: "upload", filename: "  ", text: "hello" });
check("normaliseGenerationSource upload with empty filename falls back to manual", sameSource(normUploadEmpty, manual), JSON.stringify(normUploadEmpty));

const normUploadNullText = guards.normaliseGenerationSource({ kind: "upload", filename: "a.txt", text: null });
check("normaliseGenerationSource upload keeps null text", sameSource(normUploadNullText, { kind: "upload", filename: "a.txt", text: null }), JSON.stringify(normUploadNullText));

const normSource = { kind: "upload", filename: "a.txt", text: "t" };
const normCopy = guards.normaliseGenerationSource(normSource);
check("normaliseGenerationSource returns a copy (not same reference)", normCopy !== normSource, "same reference");

const normAlien = guards.normaliseGenerationSource({ kind: "unknown", filename: "x", text: "y" });
check("normaliseGenerationSource unknown kind falls back to manual", sameSource(normAlien, manual), JSON.stringify(normAlien));

console.log(`\n== Summary ==`);
console.log(`Total: ${total}, OK: ${total - failed}, FAIL: ${failed}`);
if (failed > 0) {
  console.log(`Failed checks: ${failures.join("; ")}`);
  process.exit(1);
}