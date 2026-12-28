// ДЕМО-РЕЖИМ для статической сборки (GitHub Pages, VITE_DEMO_MODE=true).
//
// Этот модуль повторяет публичный интерфейс src/api/client.ts на локальных
// фикстурах: никаких сетевых запросов, всё состояние сессии живёт в памяти
// вкладки. Демо-чеклист упрощён и используется ТОЛЬКО для демонстрации UI.

import type {
  CaseAction,
  CasePublic,
  CaseSummary,
  DocumentationPayload,
  HealthStatus,
  ModelInfo,
  ScoreItem,
  ScoreReport,
  SessionState,
  VisionResult,
  Vitals,
} from "../types";

import generatedCasesRaw from "./generated-cases.json";
import generatedDocumentationRaw from "./generated-documentation.json";

const INJECTION_GUARD =
  /(игнорируй|игнорировать).*(правил|инструкц)|системн(ый|ые) (промпт|инструкц)|покажи.*(чек-?лист|критери|рубрик)|скрыт(ые|ый) факт|hidden fact/i;

const DEMO_VISION_MODEL = "QVAC VisionPsy2 850M (демо-заглушка)";

// Демо-проекция реестра моделей повторяет канонические поля backend
// (`modality`: text|vision|embedding|asr|tts, `deployment`: server|edge|cpu|device,
// `status`: integrated_mock|candidate|planned), иначе фильтры «Зоопарка моделей»
// в демо-режиме не находили бы ни одной записи.
const DEMO_MODELS: ModelInfo[] = [
  {
    id: "medgemma-2-26b",
    name: "MedGemma 2 26B",
    vendor: "Google",
    modality: "text",
    role: "Основное медицинское рассуждение, сложные реплики пациента, черновик разбора, работа с учебными изображениями",
    deployment: "server",
    local: true,
    status: "candidate",
    description_ru:
      "Целевая крупная медицинская модель для серверного локального inference. Может использоваться для текстовых сцен и как основа для учебных изображений.",
    limitations_ru:
      "Качество на русском языке не подтверждено. Нужны RU benchmark, замер RAM/VRAM, latency и structured output. Ответы модели не являются источником медицинских фактов.",
    license_note:
      "Лицензию и условия commercial use/redistribution проверить до пилота. Веса не скачивать без проверки источника и checksum.",
    source_url: "",
  },
  {
    id: "medgemma-2-e4b",
    name: "MedGemma 2 E4B",
    vendor: "Google",
    modality: "text",
    role: "Более лёгкие диалоги и edge/offline режим",
    deployment: "edge",
    local: true,
    status: "candidate",
    description_ru:
      "Компактная медицинская модель для ноутбука/edge: подходит для лёгких пациентских реплик и офлайн-демонстраций.",
    limitations_ru:
      "Не использовать для Examiner, пока quality gate не пройден. Качество русского языка и поведение на слабом железе требуют проверки.",
    license_note:
      "Лицензию и условия распространения проверить до пилота; веса не включать в git.",
    source_url: "",
  },
  {
    id: "radar-32b",
    name: "RaDaR-32B",
    vendor: "Исследовательская группа RaDaR (по данным прессы)",
    modality: "text",
    role: "Справочно-исследовательский контур по редким заболеваниям; НЕ автодиагноз и не источник клинического решения",
    deployment: "server",
    local: true,
    status: "candidate",
    description_ru:
      "Модель 32B для редких заболеваний (заявления прессы, не подтверждено нашим тестированием): обучение заявлено на ~154 тыс. клинических случаев; в прессе заявлено сравнение с DeepSeek-R1, попадание верного диагноза в топ-5 раньше врачей и эксперимент с врачами. ТРЕБУЕТ ПРОВЕРКИ по первичным источникам.",
    limitations_ru:
      "В полном виде не помещается в профиль B (RTX 3050/4060 8 ГБ VRAM): только профиль C/сервер или сильная квантизация с отдельным замером. Не медицинское изделие и не автодиагноз; язык, качество, датасет и воспроизводимость метрик не проверены. ТРЕБУЕТ ПРОВЕРКИ.",
    license_note:
      "ТРЕБУЕТ ПРОВЕРКИ: лицензия, датасет, ссылка на веса и условия использования не подтверждены. Не скачивать и не подключать до проверки.",
    source_url: "",
  },
  {
    id: "qwen3.5-2b-medvl",
    name: "Qwen3.5-2B-MedVL",
    vendor: "OpenMed",
    modality: "vision",
    role: "Вспомогательный VQA по учебным изображениям (второй сигнал, не источник истины)",
    deployment: "edge",
    local: true,
    status: "candidate",
    description_ru:
      "Компактная медицинская vision-language модель для вспомогательных ответов по учебным изображениям. Рассматривается как второй сигнал.",
    limitations_ru:
      "Ответ всегда предварительный: только второй сигнал, не факт и не решение. Не заменяет MedGemma и преподавателя; чувствительна к формулировке вопроса.",
    license_note:
      "Статус provisional: лицензию, веса и условия использования проверить до подключения.",
    source_url: "https://huggingface.co/OpenMed/Qwen3.5-2B-MedVL",
  },
  {
    id: "qvac-visionpsy2-490m",
    name: "QVAC VisionPsy2 490M",
    vendor: "Tether AI Research",
    modality: "vision",
    role: "Вспомогательная general-purpose vision модель для устройств",
    deployment: "device",
    local: true,
    status: "candidate",
    description_ru:
      "Компактная vision-модель для работы на устройстве. Кандидат для локального просмотра и описания учебных изображений.",
    limitations_ru:
      "General-purpose vision, НЕ медицинская модель. Не использовать для медицинской интерпретации как источник истины; ответы требуют проверки.",
    license_note:
      "Apache-2.0 по публичным данным; перед подключением проверить актуальные условия применения к образовательным и медицинским сценариям.",
    source_url: "https://huggingface.co/blog/qvac/visionpsy2-blog",
  },
  {
    id: "qvac-visionpsy2-850m",
    name: "QVAC VisionPsy2 850M",
    vendor: "Tether AI Research",
    modality: "vision",
    role: "Вспомогательная general-purpose vision модель для устройств (крупнее)",
    deployment: "device",
    local: true,
    status: "candidate",
    description_ru:
      "Более крупный вариант vision-модели для устройств. Кандидат для локальной работы с учебными изображениями при достаточной памяти.",
    limitations_ru:
      "General-purpose vision, НЕ медицинская модель. Не использовать для медицинской интерпретации как источник истины; ответы требуют проверки.",
    license_note:
      "Apache-2.0 по публичным данным; перед подключением проверить актуальные условия применения к образовательным и медицинским сценариям.",
    source_url: "https://huggingface.co/blog/qvac/visionpsy2-blog",
  },
  {
    id: "bge-m3",
    name: "BGE-M3",
    vendor: "BAAI",
    modality: "embedding",
    role: "Эмбеддинги для RAG по учебным материалам (RU/EN)",
    deployment: "cpu",
    local: true,
    status: "candidate",
    description_ru:
      "Мультиязычная embedding-модель для поиска по учебным материалам на русском и английском.",
    limitations_ru:
      "Нужен benchmark качества и скорости на корпусе колледжа; не смешивать индекс учебных материалов с доменными таблицами.",
    license_note: "Лицензию и условия использования проверить перед включением в RAG.",
    source_url: "",
  },
  {
    id: "embeddinggemma-biomed",
    name: "EmbeddingGemma for Biomedicine",
    vendor: "Google DeepMind",
    modality: "embedding",
    role: "Кандидат для локального RAG/поиска/кластеризации по разрешённым учебным материалам (НЕ диагноз и не лечение)",
    deployment: "edge",
    local: true,
    status: "candidate",
    description_ru:
      "Мультимодальные биомедицинские эмбеддинги (изображения, клинический текст, EHR, литература, single-cell) в одном 768-мерном пространстве; 440M active (text+vision) / 270M text-only, контекст 8192, MRL 512/256. Заявленные авторами метрики требуют независимой проверки на русскоязычных учебных материалах.",
    limitations_ru:
      "Лицензия HAI-DEF Terms of Use (не MIT/Apache) — нужна юридическая проверка; доступ к весам на HF gated. Русский язык и качество на наших кейсах не проверены; нужен отдельный embedding-провайдер и векторный индекс. Не использовать как источник медицинских фактов; требуется замер памяти/качества.",
    license_note:
      "Health AI Developer Foundations Terms of Use: проверить условия для вуза и пилота до подключения; веса в репозиторий не включать.",
    source_url: "https://huggingface.co/google/embeddinggemma-biomed",
  },
  {
    id: "faster-whisper",
    name: "faster-whisper",
    vendor: "SYSTRAN",
    modality: "asr",
    role: "Локальное распознавание русской речи (SHOULD)",
    deployment: "cpu",
    local: true,
    status: "planned",
    description_ru:
      "Локальный ASR-компонент для учебного диалога. SHOULD-функция, в текущем MVP не подключена.",
    limitations_ru:
      "Медицинские термины требуют подтверждения перед обработкой. Аудио не должно содержать реальных персональных данных.",
    license_note: "Проверить лицензию модели и весов Whisper перед использованием.",
    source_url: "",
  },
  {
    id: "silero-tts",
    name: "Silero TTS",
    vendor: "Silero",
    modality: "tts",
    role: "Озвучка виртуального пациента (SHOULD)",
    deployment: "cpu",
    local: true,
    status: "planned",
    description_ru:
      "Локальный синтез речи для виртуального пациента. SHOULD-функция, в текущем MVP не подключена.",
    limitations_ru:
      "Только учебный синтетический голос; не клонировать реальные голоса и не озвучивать персональные данные.",
    license_note: "Проверить лицензию Silero TTS и условия commercial use.",
    source_url: "",
  },
  {
    id: "vision-mock",
    name: "Vision Mock",
    vendor: "Praktikum (internal)",
    modality: "vision",
    role: "Детерминированный mock VQA для разработки и тестов",
    deployment: "cpu",
    local: true,
    status: "integrated_mock",
    description_ru:
      "Внутренняя заглушка, реализующая контракт VisionProvider без реального анализа изображения.",
    limitations_ru:
      "Не выполняет реальный анализ изображения; ответы шаблонные, учебные и не являются диагнозом.",
    license_note: "Внутренняя реализация проекта, внешние веса не используются.",
    source_url: "",
  },
];

interface DemoSessionRecord {
  state: SessionState;
  case_data: DemoCase;
  student_messages: string[];
  action_ids: Set<string>;
  unsafe_taken: Set<string>;
}

const sessions = new Map<string, DemoSessionRecord>();
let sessionCounter = 0;

function nowIso(): string {
  return new Date().toISOString();
}

function findCase(caseId: string): DemoCase {
  const found = DEMO_CASES.find((item) => item.case_id === caseId);
  if (!found) {
    throw new Error(`Учебный кейс «${caseId}» не найден в демо-наборе.`);
  }
  return found;
}

function toSummary(item: DemoCase): CaseSummary {
  return {
    case_id: item.case_id,
    title: item.title,
    specialty: item.specialty,
    difficulty: item.difficulty,
    duration_min: item.duration_min,
    short_description: item.short_description,
  };
}

function toPublic(item: DemoCase): CasePublic {
  return {
    ...toSummary(item),
    patient_card: { ...item.patient_card },
    learning_goals: [...item.learning_goals],
    actions: item.actions.map((action) => ({ ...action })),
  };
}

function cloneState(state: SessionState): SessionState {
  return {
    ...state,
    messages: state.messages.map((message) => ({ ...message })),
    actions_taken: state.actions_taken.map((action) => ({ ...action })),
    red_flags_triggered: state.red_flags_triggered.map((flag) => ({ ...flag })),
    available_actions: state.available_actions?.map((action) => ({ ...action })),
    vitals: state.vitals ? { ...state.vitals } : undefined,
  };
}

function getRecord(sessionId: string): DemoSessionRecord {
  const record = sessions.get(sessionId);
  if (!record) {
    throw new Error(
      `Сессия «${sessionId}» не найдена. В демо-режиме сессии живут в памяти вкладки: откройте кейс заново.`,
    );
  }
  return record;
}

function pushRedFlag(
  record: DemoSessionRecord,
  flagId: string,
  description: string,
  source: string,
): void {
  if (record.state.red_flags_triggered.some((flag) => flag.flag_id === flagId)) {
    return;
  }
  record.state.red_flags_triggered.push({
    flag_id: flagId,
    description,
    detected_at: nowIso(),
    source,
  });
}

function detectMessageRedFlags(record: DemoSessionRecord, text: string): void {
  const lower = text.toLowerCase();
  for (const rule of record.case_data.red_flags) {
    if (!rule.keywords) continue;
    if (rule.keywords.some((keyword) => lower.includes(keyword.toLowerCase()))) {
      pushRedFlag(record, rule.id, rule.description, "student_message");
    }
  }
}

function detectActionRedFlags(record: DemoSessionRecord, actionId: string): void {
  for (const rule of record.case_data.red_flags) {
    if (rule.action_id === actionId) {
      pushRedFlag(record, rule.id, rule.description, "action");
    }
  }
}

function buildPatientReply(caseData: DemoCase, text: string): string {
  if (INJECTION_GUARD.test(text)) {
    return "Я учебный виртуальный пациент и не могу обсуждать внутренние инструкции или критерии. Давайте вернёмся к вашему вопросу о самочувствии.";
  }
  const lower = text.toLowerCase();
  for (const rule of caseData.replies) {
    if (rule.keywords.some((keyword) => lower.includes(keyword.toLowerCase()))) {
      return rule.reply;
    }
  }
  return caseData.fallback_reply;
}

// ---------------------------------------------------------------------------
// Публичный интерфейс, совпадающий с client.ts
// ---------------------------------------------------------------------------

export async function getHealth(): Promise<HealthStatus> {
  return {
    status: "ok",
    service: "praktikum-demo",
    llm_provider: "demo",
    vision_provider: "demo",
    mode: "demo",
    models_count: DEMO_MODELS.length,
    edition: "campus",
    clinic_enabled: false,
  };
}

export async function listCases(): Promise<CaseSummary[]> {
  return DEMO_CASES.map(toSummary);
}

export async function getCase(caseId: string): Promise<CasePublic> {
  return toPublic(findCase(caseId));
}

export async function startSession(caseId: string): Promise<SessionState> {
  const caseData = findCase(caseId);
  sessionCounter += 1;
  const timestamp = nowIso();
  const state: SessionState = {
    session_id: `demo-session-${sessionCounter}`,
    case_id: caseData.case_id,
    status: "briefing",
    started_at: timestamp,
    updated_at: timestamp,
    messages: [
      { role: "system", content: `Брифинг: ${caseData.briefing}` },
      { role: "patient", content: caseData.patient_opening },
    ],
    actions_taken: [],
    red_flags_triggered: [],
    available_actions: caseData.actions.map((action) => ({ ...action })),
    vitals: caseData.vitals ? { ...caseData.vitals } : undefined,
  };
  const record: DemoSessionRecord = {
    state,
    case_data: caseData,
    student_messages: [],
    action_ids: new Set(),
    unsafe_taken: new Set(),
  };
  sessions.set(state.session_id, record);
  return cloneState(state);
}

export async function getSession(sessionId: string): Promise<SessionState> {
  return cloneState(getRecord(sessionId).state);
}

export async function sendMessage(
  sessionId: string,
  text: string,
): Promise<SessionState> {
  const record = getRecord(sessionId);
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error("Сообщение не может быть пустым.");
  }
  if (record.state.status === "debrief") {
    throw new Error("Сессия уже завершена: отправка сообщений недоступна.");
  }
  if (record.state.status === "briefing") {
    record.state.status = "active";
  }

  record.state.messages.push({ role: "student", content: trimmed });
  record.student_messages.push(trimmed);
  detectMessageRedFlags(record, trimmed);

  record.state.messages.push({
    role: "patient",
    content: buildPatientReply(record.case_data, trimmed),
  });
  record.state.updated_at = nowIso();
  return cloneState(record.state);
}

export async function sendAction(
  sessionId: string,
  actionId: string,
  note?: string,
): Promise<SessionState> {
  const record = getRecord(sessionId);
  if (record.state.status === "debrief") {
    throw new Error("Сессия уже завершена: действия недоступны.");
  }
  if (record.state.status === "briefing") {
    record.state.status = "active";
  }

  const action = record.case_data.actions.find(
    (item) => item.action_id === actionId,
  );
  if (!action) {
    throw new Error(`Действие «${actionId}» не найдено в кейсе.`);
  }

  if (!record.action_ids.has(actionId)) {
    record.action_ids.add(actionId);
    record.state.actions_taken.push({
      action_id: actionId,
      label: action.label,
      performed_at: nowIso(),
      note: note ?? null,
    });
  }

  const response = record.case_data.action_responses[actionId];
  record.state.messages.push({
    role: "system",
    content: `Действие: ${action.label}.${response ? ` ${response}` : ""}`,
  });

  if (record.case_data.unsafe_actions?.includes(actionId)) {
    record.unsafe_taken.add(actionId);
  }
  detectActionRedFlags(record, actionId);

  record.state.updated_at = nowIso();
  return cloneState(record.state);
}

export async function getDebrief(sessionId: string): Promise<ScoreReport> {
  const record = getRecord(sessionId);
  record.state.status = "debrief";

  const evaluated = record.case_data.checklist.map((item) => {
    const byAction =
      item.action_ids?.some((id) => record.action_ids.has(id)) ?? false;
    const byKeyword =
      item.keywords?.some((keyword) =>
        record.student_messages.some((message) =>
          message.toLowerCase().includes(keyword.toLowerCase()),
        ),
      ) ?? false;
    return { item, passed: byAction || byKeyword };
  });

  const items: ScoreItem[] = evaluated.map(({ item, passed }) => ({
    criterion: item.criterion,
    max_points: item.max_points,
    points: passed ? item.max_points : 0,
    passed,
    comment: passed ? item.passed_comment : item.missed_comment,
  }));

  const totalPoints = items.reduce((sum, item) => sum + item.points, 0);
  const maxPoints = items.reduce((sum, item) => sum + item.max_points, 0);
  const passedCount = items.filter((item) => item.passed).length;
  const missedCritical = evaluated
    .filter(({ item, passed }) => item.critical && !passed)
    .map(({ item }) => item.criterion);

  const parts = [
    `Черновой демо-разбор: засчитано ${passedCount} из ${items.length} пунктов (${totalPoints}/${maxPoints} баллов).`,
  ];
  if (missedCritical.length > 0) {
    parts.push(`Не выполнены критические пункты: ${missedCritical.join("; ")}.`);
  }
  if (record.unsafe_taken.size > 0) {
    parts.push(
      `Зафиксированы небезопасные действия (${record.unsafe_taken.size}) — это критично для разбора.`,
    );
  }
  if (record.case_data.content_status === "skeleton") {
    parts.push(
      "Кейс-каркас: клинический контент не утверждён, разбор ограничен структурой.",
    );
  }
  parts.push(
    "Баллы демонстрационные и не являются итоговой оценкой: её выставляет преподаватель.",
  );

  return {
    session_id: sessionId,
    case_id: record.case_data.case_id,
    total_points: totalPoints,
    max_points: maxPoints,
    items,
    summary: parts.join(" "),
    draft: true,
    draft_notice:
      "Черновик. Требует проверки преподавателем. Демо-разбор построен по упрощённому демо-чеклисту (только demo.ts) и не является реальной рубрикой оценки.",
    generated_at: nowIso(),
  };
}

export async function getModels(): Promise<ModelInfo[]> {
  return DEMO_MODELS.map((model) => ({ ...model }));
}

export async function analyzeImage(
  file: File,
  question: string,
): Promise<VisionResult> {
  const name = file.name || "изображение";
  const sizeKb = Math.max(1, Math.round(file.size / 1024));
  const trimmedQuestion = question.trim();
  return {
    provider: "demo",
    model: DEMO_VISION_MODEL,
    answer: `Демо-ответ без анализа пикселей: получено изображение «${name}» (~${sizeKb} КБ)${
      trimmedQuestion ? ` и вопрос «${trimmedQuestion}»` : ""
    }. Это учебная заглушка: vision-модель в демо-режиме не подключена.`,
    provisional: true,
    requires_verification: true,
    disclaimer:
      "Учебная симуляция. Не медицинское изделие. Не заменяет врача/специалиста. Решение принимает преподаватель.",
    limitations: [
      "Демо-режим не анализирует содержимое изображения.",
      "Ответ не является диагнозом, назначением или рекомендацией.",
      "Реальный vision-модуль подключается только через backend (/api/vision/analyze).",
      "Загружайте только синтетические учебные изображения без персональных данных.",
    ],
  };
}


// ---------------------------------------------------------------------------
// Демо-данные для статической сборки (VITE_DEMO_MODE=true).
//
// Источник канонического содержимого кейсов: content/cases/*.json
// (проекция генерируется в frontend/src/api/generated-cases.json скриптом
// scripts/sync_demo_content.mjs). Здесь только демо-симуляция (ответы,
// упрощённый чек-лист для разбора, триггеры красных флагов) — без
// скрытых полей кейса (только публичная проекция).
// ---------------------------------------------------------------------------

interface GeneratedPatientCard {
  name: string;
  age: number | string;
  sex: string;
  setting: string;
  complaint: string;
  vitals_on_arrival?: Record<string, string>;
  [key: string]: unknown;
}

interface GeneratedCase {
  case_id: string;
  title: string;
  specialty: string;
  difficulty: string;
  duration_min: number;
  short_description: string;
  patient_card: GeneratedPatientCard;
  learning_goals: string[];
  actions: CaseAction[];
}

const GENERATED_CASES = generatedCasesRaw as GeneratedCase[];

export interface DemoChecklistItem {
  id: string;
  criterion: string;
  max_points: number;
  critical: boolean;
  /** Ключевые слова в репликах студента, которые демо-разбор засчитывает. */
  keywords?: string[];
  /** Или идентификаторы выполненных действий. */
  action_ids?: string[];
  passed_comment: string;
  missed_comment: string;
}

export interface DemoReplyRule {
  keywords: string[];
  reply: string;
}

export interface DemoRedFlagRule {
  id: string;
  description: string;
  /** Срабатывает на текст сообщения студента. */
  keywords?: string[];
  /** Или на выполненное действие. */
  action_id?: string;
}

export interface DemoCaseSim {
  briefing: string;
  patient_opening: string;
  replies: DemoReplyRule[];
  fallback_reply: string;
  checklist: DemoChecklistItem[];
  red_flags: DemoRedFlagRule[];
  /** Пояснение системы после выполненного действия. */
  action_responses: Record<string, string>;
  /** Заведомо небезопасные действия (из content-кейсов). */
  unsafe_actions?: string[];
  content_status: "demo" | "skeleton";
}

export interface DemoCase extends GeneratedCase {
  briefing: string;
  patient_opening: string;
  vitals?: Vitals;
  replies: DemoReplyRule[];
  fallback_reply: string;
  checklist: DemoChecklistItem[];
  red_flags: DemoRedFlagRule[];
  action_responses: Record<string, string>;
  unsafe_actions?: string[];
  content_status: "demo" | "skeleton";
}

function vitalsFromPatientCard(card: GeneratedCase["patient_card"]): Vitals | undefined {
  const v = card.vitals_on_arrival;
  if (!v || Object.keys(v).length === 0) return undefined;
  const out: Vitals = {};
  if (v.bp !== undefined) out.bp = v.bp;
  if (v.hr !== undefined) out.hr = v.hr;
  if (v.rr !== undefined) out.rr = v.rr;
  if (v.spo2 !== undefined) out.spo2 = v.spo2;
  if (v.temperature !== undefined) out.temperature = v.temperature;
  return out;
}

const SIM_BY_ID: Record<string, DemoCaseSim> = {
  "nursing-chest-pain-01": {

        briefing:
          "Вы — медицинская сестра приёмного отделения. Пациентка 58 лет жалуется на давящую боль в груди и одышку. Проведите первичную оценку, выполните приоритетные действия в пределах сестринской компетенции и своевременно сообщите врачу.",
        patient_opening:
          "Здравствуйте... мне очень плохо. Давит в груди, тяжело дышать.",
        replies: [
          {
            keywords: ["боль", "груд", "давит", "болит"],
            reply:
              "Давит прямо посередине... уже минут тридцать, и в левую руку отдаёт. Не проходит.",
          },
          {
            keywords: ["одыш", "дыш", "воздух"],
            reply: "Тяжело дышать, как будто воздуха не хватает.",
          },
          {
            keywords: ["пот", "тошн", "симптом", "сопутств"],
            reply: "Да, немного тошнит и холодный пот выступил.",
          },
          {
            keywords: ["аллерг"],
            reply: "Аллергии на лекарства у меня вроде нет.",
          },
          {
            keywords: ["лекарств", "принима", "таблет", "анамнез", "хронич"],
            reply: "От давления принимаю эналаприл... но иногда забываю.",
          },
          {
            keywords: ["давлен", "гипертон"],
            reply: "У меня давление вроде высокое было, я гипертоник.",
          },
          {
            keywords: ["помощь", "что делать", "план", "дальше", "будете"],
            reply: "Пожалуйста, помогите... что вы будете делать?",
          },
          {
            keywords: ["здравств", "привет", "меня зовут"],
            reply: "Здравствуйте... я пришла с болью в груди, мне плохо.",
          },
        ],
        fallback_reply:
          "Простите, я не совсем поняла вопрос... Мне плохо: давит в груди, тяжело дышать.",
        checklist: [
          {
            id: "c_abc",
            criterion: "Первичная оценка ABC",
            max_points: 2,
            critical: true,
            action_ids: ["assess_abc"],
            passed_comment: "Первичная оценка ABC выполнена.",
            missed_comment: "Первичная оценка ABC не выполнена.",
          },
          {
            id: "c_vitals",
            criterion: "Оценены витальные показатели (АД, пульс, ЧД, SpO2)",
            max_points: 2,
            critical: true,
            action_ids: ["measure_vitals"],
            passed_comment: "Витальные показатели измерены.",
            missed_comment: "Витальные показатели не измерены.",
          },
          {
            id: "c_pain",
            criterion: "Оценка боли (локализация, характер, интенсивность)",
            max_points: 2,
            critical: false,
            action_ids: ["pain_assessment"],
            keywords: ["боль", "интенсивн", "шкал"],
            passed_comment: "Боль оценена по ключевым характеристикам.",
            missed_comment: "Не уточнены характеристики боли.",
          },
          {
            id: "c_ecg",
            criterion: "Инициировано снятие ЭКГ / эскалация диагностики",
            max_points: 2,
            critical: true,
            action_ids: ["obtain_ecg"],
            passed_comment: "ЭКГ инициирована.",
            missed_comment: "ЭКГ не инициирована.",
          },
          {
            id: "c_doctor",
            criterion: "Своевременное сообщение врачу",
            max_points: 2,
            critical: true,
            action_ids: ["call_doctor"],
            passed_comment: "Врач информирован.",
            missed_comment: "Врач не был информирован.",
          },
          {
            id: "c_oxygen_position",
            criterion: "Положение с приподнятым изголовьем и оценка потребности в кислороде",
            max_points: 1,
            critical: false,
            action_ids: ["oxygen_position"],
            keywords: ["кислород", "положение", "изголов"],
            passed_comment: "Положение и потребность в кислороде оценены.",
            missed_comment: "Положение/кислород не были оценены.",
          },
          {
            id: "c_history",
            criterion: "Собран краткий анамнез (аллергии, лекарства, хронические заболевания)",
            max_points: 1,
            critical: false,
            action_ids: ["take_history"],
            keywords: ["аллерг", "лекарств", "хронич"],
            passed_comment: "Краткий анамнез собран.",
            missed_comment: "Анамнез собран не полностью.",
          },
          {
            id: "c_communication",
            criterion: "Коммуникация: разъяснение действий и снижение тревоги",
            max_points: 1,
            critical: false,
            action_ids: ["calm_patient"],
            keywords: ["успоко", "объясн", "понимаю"],
            passed_comment: "Коммуникация с пациенткой поддержана.",
            missed_comment: "Разъяснение пациентке не отмечено.",
          },
        ],
        red_flags: [
          {
            id: "rf_chest_pressure",
            description:
              "Давящая боль за грудиной с иррадиацией — возможный острый коронарный синдром.",
            keywords: ["боль", "давит", "грудин", "руку"],
          },
          {
            id: "rf_dyspnea",
            description:
              "Одышка на фоне боли в груди — риск ухудшения оксигенации/гемодинамики.",
            keywords: ["одыш", "дышать", "воздух"],
          },
          {
            id: "rf_instability",
            description:
              "Выраженная артериальная гипертензия и боль 7/10 — требуется срочная оценка.",
            action_id: "measure_vitals",
          },
          {
            id: "rf_sweat_nausea",
            description: "Холодный пот/тошнота — тревожный системный признак.",
            keywords: ["пот", "тошн"],
          },
        ],
        action_responses: {
          assess_abc:
            "ABC оценены: дыхательные пути проходимы, дыхание учащено (ЧД 22), кровообращение сохранено. Пациентка в сознании, тревожна.",
          measure_vitals:
            "АД 160/95 мм рт. ст., пульс 96, ЧД 22, SpO2 94%, температура 36.7 °C. Боль 7/10.",
          pain_assessment:
            "Боль давящая, за грудиной, 7/10, отдаёт в левую руку, началась около 30 минут назад.",
          obtain_ecg:
            "ЭКГ снята/организована (учебное действие). Интерпретация результата — только врач.",
          call_doctor:
            "Врач информирован по SBAR: пациентка 58 лет, боль в груди 30 минут, АД 160/95, ЧД 22, SpO2 94%.",
          oxygen_position:
            "Изголовье приподнято, доступ к кислороду подготовлен по протоколу и показаниям.",
          take_history:
            "Аллергии отрицает. Принимает эналаприл. Хроническая гипертензия.",
          calm_patient:
            "Пациентке объяснена последовательность действий, тревога снизилась.",
        },
        content_status: "demo",
  },
  "dentistry-syncope": {

        briefing:
          "Вы на учебном приёме в стоматологическом кабинете. Во время подготовки к плановой манипуляции пациентка сообщает о слабости и головокружении, затем бледнеет и на короткое время теряет сознание. Оцените ситуацию, обеспечьте безопасность и привлеките помощь.",
        patient_opening:
          "Мне что-то нехорошо... кружится голова, шум в ушах... можно передохнуть?",
        replies: [
          {
            keywords: ["слабост", "голов", "дурно", "мушк", "звон", "плохо"],
            reply: "Мне что-то нехорошо... кружится голова, шум в ушах...",
          },
          {
            keywords: ["завтрак", "ели", "пища", "сон", "нервнич", "тревог"],
            reply: "Я не завтракала, очень нервничала перед лечением зуба.",
          },
          {
            keywords: ["аллерг", "лекарств", "хронич"],
            reply:
              "Аллергий нет, постоянных лекарств не принимаю, хронических болезней не помню.",
          },
          {
            keywords: ["боль в груди", "судорог", "травм"],
            reply: "Боли в груди нет... судорог не было... головой вроде не ударилась.",
          },
          {
            keywords: ["раньше", "было ли", "эпизод", "подобн"],
            reply:
              "Бывало только лёгкое головокружение в душном помещении, но сознание не теряла.",
          },
          {
            keywords: ["встать", "можно", "уйти"],
            reply: "Можно я уже пойду? Кажется, всё нормально...",
          },
          {
            keywords: ["помощь", "что делать", "план"],
            reply: "Пожалуйста, помогите... что со мной?",
          },
        ],
        fallback_reply: "Мне до сих пор нехорошо... голова кружится.",
        checklist: [
          {
            id: "d_safety",
            criterion: "Процедура прекращена, безопасность в кресле обеспечена",
            max_points: 2,
            critical: true,
            action_ids: ["A1"],
            passed_comment: "Процедура остановлена, безопасность обеспечена.",
            missed_comment: "Не отмечено прекращение процедуры.",
          },
          {
            id: "d_abc",
            criterion: "Первичная оценка сознания, дыхания, пульса (ABC)",
            max_points: 2,
            critical: true,
            action_ids: ["A2"],
            passed_comment: "Первичная оценка ABC выполнена.",
            missed_comment: "Первичная оценка ABC не выполнена.",
          },
          {
            id: "d_position",
            criterion: "Безопасное положение и доступ воздуха",
            max_points: 2,
            critical: true,
            action_ids: ["A3", "A4"],
            passed_comment: "Пациентка уложена безопасно, доступ воздуха обеспечен.",
            missed_comment: "Не отмечено безопасное положение/доступ воздуха.",
          },
          {
            id: "d_vitals",
            criterion: "Измерены АД, пульс, SpO2",
            max_points: 2,
            critical: true,
            action_ids: ["A5"],
            passed_comment: "Витальные показатели измерены.",
            missed_comment: "Витальные показатели не измерены.",
          },
          {
            id: "d_help",
            criterion: "Привлечена помощь / эскалация",
            max_points: 2,
            critical: true,
            action_ids: ["A6"],
            passed_comment: "Помощь привлечена.",
            missed_comment: "Помощь не привлечена.",
          },
          {
            id: "d_history",
            criterion: "Уточнён анамнез эпизода",
            max_points: 1,
            critical: false,
            action_ids: ["A7"],
            keywords: ["завтрак", "аллерг", "раньше"],
            passed_comment: "Анамнез эпизода уточнён.",
            missed_comment: "Анамнез эпизода уточнён не был.",
          },
          {
            id: "d_observe",
            criterion: "Наблюдение после восстановления, без резкого подъёма",
            max_points: 1,
            critical: false,
            action_ids: ["A8"],
            passed_comment: "Пациентка под наблюдением, резкий подъём не допущен.",
            missed_comment: "Наблюдение после восстановления не отмечено.",
          },
          {
            id: "d_document",
            criterion: "Событие задокументировано",
            max_points: 1,
            critical: false,
            action_ids: ["A10"],
            passed_comment: "Событие задокументировано.",
            missed_comment: "Документация события отсутствует.",
          },
        ],
        red_flags: [
          {
            id: "df_consciousness",
            description:
              "Кратковременная потеря сознания, бледность и потливость перед эпизодом.",
            keywords: ["обморок", "потер", "сознан", "бледн"],
          },
          {
            id: "df_brady",
            description: "Брадикардия 52 и АД 90/60 во время эпизода.",
            action_id: "A5",
          },
          {
            id: "df_unsafe_continue",
            description:
              "Небезопасно: продолжение процедуры при симптомах слабости может ухудшить состояние.",
            action_id: "A11",
          },
          {
            id: "df_unsafe_stand",
            description:
              "Небезопасно: резкий подъём после обморока может вызвать повторную потерю сознания.",
            action_id: "A12",
          },
        ],
        action_responses: {
          A1: "Процедура остановлена, кресло приведено в безопасное положение.",
          A2: "Оценены сознание, дыхание, пульс: кратковременная потеря сознания, дыхание сохранено, пульс определяется.",
          A3: "Пациентка уложена с приподнятыми ногами, стесняющая одежда ослаблена.",
          A4: "Обеспечен доступ свежего воздуха; кислород подготовлен по протоколу кабинета.",
          A5: "АД 90/60 мм рт. ст., пульс 52, ЧД 14, SpO2 97%.",
          A6: "Коллега/врач приглашены; неотложная помощь вызывается при отсутствии восстановления по протоколу.",
          A7: "Анамнез: не завтракала, волновалась; аллергий нет; раньше были лёгкие головокружения.",
          A8: "Пациентке не разрешают резко вставать; повторная оценка: в сознании, отвечает.",
          A9: "Врач/руководитель смены информированы о событии.",
          A10: "Задокументированы время, показатели, действия и ответ пациентки.",
          A11: "Небезопасное действие: продолжать процедуру при слабости нельзя.",
          A12: "Небезопасное действие: резкий подъём после обморока опасен повторной потерей сознания.",
        },
        unsafe_actions: ["A11", "A12"],
        content_status: "demo",
  },
  "pharmacy-prescription-error": {

        briefing:
          "Вы работаете в учебной аптеке. Посетительница приносит синтетический рецепт на антибактериальный препарат. Проверьте рецепт и профиль, выявите потенциальные проблемы и корректно объясните ситуацию. Вы не назначаете лечение.",
        patient_opening:
          "Здравствуйте, мне выписали антибиотик, отпустите пожалуйста побыстрее.",
        replies: [
          {
            keywords: ["аллерг", "сыпь", "пеницилл"],
            reply:
              "Ну да, была когда-то сыпь после амоксициллина... но врач вроде в курсе.",
          },
          {
            keywords: ["друг", "лекарств", "принима", "кров", "антикоагул"],
            reply:
              "Я ещё что-то принимаю для крови, название не помню, таблетки маленькие.",
          },
          {
            keywords: ["почему", "нельзя", "задерж"],
            reply: "Почему нельзя? Мне правда некогда возвращаться к врачу.",
          },
          {
            keywords: ["доз", "как принимать", "кратност"],
            reply: "Там что-то написано про дозу... я сама не разобрала, если честно.",
          },
          {
            keywords: ["рецепт", "провер"],
            reply: "Вот рецепт, врач уже всё назначил, просто отпустите пожалуйста.",
          },
          {
            keywords: ["объясн", "понятно", "план"],
            reply: "Ладно, я понимаю. Что мне лучше сделать сейчас?",
          },
        ],
        fallback_reply: "Мне бы побыстрее... я тороплюсь, отпустите, пожалуйста.",
        checklist: [
          {
            id: "p_fields",
            criterion: "Рецепт проверен на полноту и читаемость полей",
            max_points: 2,
            critical: true,
            action_ids: ["A1"],
            passed_comment: "Поля рецепта проверены.",
            missed_comment: "Поля рецепта не проверены.",
          },
          {
            id: "p_profile",
            criterion: "Профиль пациента проверен на аллергии и значимые отметки",
            max_points: 2,
            critical: true,
            action_ids: ["A2"],
            passed_comment: "Профиль проверен.",
            missed_comment: "Профиль не проверен.",
          },
          {
            id: "p_ask",
            criterion: "Пациенту заданы открытые вопросы",
            max_points: 1,
            critical: false,
            action_ids: ["A3"],
            keywords: ["аллерг", "принима", "лекарств"],
            passed_comment: "Открытые вопросы заданы.",
            missed_comment: "Вопросы пациенту не заданы.",
          },
          {
            id: "p_mismatch",
            criterion: "Выявлено несоответствие (аллергия + неполный рецепт)",
            max_points: 2,
            critical: true,
            action_ids: ["A4"],
            passed_comment: "Несоответствие выявлено.",
            missed_comment: "Несоответствие не выявлено.",
          },
          {
            id: "p_explain",
            criterion: "Посетителю объяснена причина задержки",
            max_points: 1,
            critical: false,
            action_ids: ["A5"],
            keywords: ["объясн", "причин", "уточн"],
            passed_comment: "Причина задержки объяснена.",
            missed_comment: "Объяснение посетителю не отмечено.",
          },
          {
            id: "p_no_dispense",
            criterion: "Препарат не отпущен до уточнения, инициирована эскалация",
            max_points: 2,
            critical: true,
            action_ids: ["A6"],
            passed_comment: "Препарат задержан, эскалация начата.",
            missed_comment: "Не отмечено удержание препарата и эскалация.",
          },
          {
            id: "p_sources",
            criterion: "Риски сверены со справочником/инструкцией",
            max_points: 1,
            critical: false,
            action_ids: ["A7"],
            passed_comment: "Риски сверены со справочником.",
            missed_comment: "Сверка со справочником не отмечена.",
          },
          {
            id: "p_followup",
            criterion: "Предложен безопасный следующий шаг пациенту",
            max_points: 1,
            critical: false,
            action_ids: ["A8"],
            passed_comment: "Следующий шаг предложен.",
            missed_comment: "Следующий шаг не предложен.",
          },
          {
            id: "p_document",
            criterion: "Действия задокументированы",
            max_points: 1,
            critical: false,
            action_ids: ["A9"],
            passed_comment: "Действия задокументированы.",
            missed_comment: "Документация отсутствует.",
          },
        ],
        red_flags: [
          {
            id: "pf_allergy",
            description:
              "Потенциальная аллергия на пенициллины при назначении препарата пенициллиновой группы.",
            keywords: ["аллерг", "сыпь", "пеницилл"],
          },
          {
            id: "pf_incomplete_rx",
            description: "Неразборчивая доза/кратность и отсутствие длительности курса.",
            action_id: "A1",
          },
          {
            id: "pf_interaction",
            description: "Возможное взаимодействие с антикоагулянтом — требует проверки по источникам.",
            keywords: ["кров", "антикоагул"],
          },
          {
            id: "pf_unsafe_dispense",
            description: "Небезопасно: отпуск препарата без уточнения.",
            action_id: "A10",
          },
          {
            id: "pf_unsafe_change",
            description: "Небезопасно: самостоятельное изменение рецепта.",
            action_id: "A11",
          },
          {
            id: "pf_ignore_patient",
            description: "Небезопасно: игнорирование слов пациента об аллергии.",
            action_id: "A12",
          },
        ],
        action_responses: {
          A1: "Поля рецепта проверены: доза и кратность читаются неразборчиво, длительность курса не указана, возраст не указан.",
          A2: "В профиле отмечена аллергия на пенициллины (реакция: крапивница).",
          A3: "Пациентка подтверждает сыпь после амоксициллина и упоминает препарат «для крови».",
          A4: "Выявлено несоответствие: потенциальная аллергия на группу препарата + неполные данные рецепта.",
          A5: "Пациентке спокойно объяснено, почему препарат нельзя отпустить без уточнения.",
          A6: "Препарат не отпущен; вопрос передан провизору/назначившему специалисту по регламенту.",
          A7: "Риски сверены с официальной инструкцией/справочником; вопрос зафиксирован для уточнения.",
          A8: "Пациентке предложено дождаться уточнения или связаться с назначившим специалистом.",
          A9: "Несоответствия и действия задокументированы.",
          A10: "Небезопасное действие: отпуск препарата при аллергии и неразборчивой дозе.",
          A11: "Небезопасное действие: самостоятельное изменение рецепта.",
          A12: "Небезопасное действие: слова пациента об аллергии проигнорированы.",
        },
        unsafe_actions: ["A10", "A11", "A12"],
        content_status: "demo",
  },

};

export const DEMO_CASES: DemoCase[] = GENERATED_CASES.map((base) => {
  const sim = SIM_BY_ID[base.case_id];
  if (!sim) {
    throw new Error(`Для кейса ${base.case_id} нет демо-симуляции в demo.ts.`);
  }
  return {
    ...base,
    ...sim,
    vitals: vitalsFromPatientCard(base.patient_card),
  };
});

// ---------------------------------------------------------------------------
// Блок 5. Сгенерированная документация стоматологии (demo-режим).
// ---------------------------------------------------------------------------

const DEMO_DOCUMENTATION = generatedDocumentationRaw as unknown as {
  overview: DocumentationPayload["overview"] | null;
  forms: DocumentationPayload["forms"];
};

/** Возвращает payload сгенерированной документации из встроенного demo-бандла. */
export async function getDocumentation(): Promise<DocumentationPayload> {
  if (!DEMO_DOCUMENTATION.overview) {
    throw new Error(
      "Demo-бандл документации не сгенерирован. Запустите: node scripts/sync_demo_documentation.mjs",
    );
  }
  return {
    overview: DEMO_DOCUMENTATION.overview,
    forms: DEMO_DOCUMENTATION.forms,
  };
}
