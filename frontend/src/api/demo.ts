// ДЕМО-РЕЖИМ для статической сборки (GitHub Pages, VITE_DEMO_MODE=true).
//
// Этот модуль повторяет публичный интерфейс src/api/client.ts на локальных
// фикстурах: никаких сетевых запросов, всё состояние сессии живёт в памяти
// вкладки. Демо-чеклист упрощён и используется ТОЛЬКО для демонстрации UI.

import type {
  CaseAction,
  CasePublic,
  CaseSummary,
  HealthStatus,
  ModelInfo,
  ScoreItem,
  ScoreReport,
  SessionState,
  VisionResult,
  Vitals,
} from "../types";

const INJECTION_GUARD =
  /(игнорируй|игнорировать).*(правил|инструкц)|системн(ый|ые) (промпт|инструкц)|покажи.*(чек-?лист|критери|рубрик)|скрыт(ые|ый) факт|hidden fact/i;

const DEMO_VISION_MODEL = "QVAC VisionPsy2 850M (демо-заглушка)";

const DEMO_MODELS: ModelInfo[] = [
  {
    id: "medgemma-2-26b",
    name: "MedGemma 2 26B",
    vendor: "Google",
    modality: "Текст и медицинские изображения",
    role: "Основная медицинская модель: сложные ответы виртуального пациента, черновик разбора, работа с учебными изображениями.",
    deployment: "Сервер on-prem (Ollama/vLLM)",
    local: true,
    status: "Целевая · требует проверки",
    description_ru:
      "Серверная модель для сложных кейсов и подготовки разбора. Вызывается только через backend-провайдер, никогда напрямую из UI.",
    limitations_ru:
      "Англоязычный крен: качество русского языка и клинические ответы требуют собственного бенчмарка. Не принимает итоговых решений за преподавателя.",
    license_note: "Лицензию и условия использования проверить до пилота.",
    source_url: "https://huggingface.co/google",
  },
  {
    id: "medgemma-2-e4b",
    name: "MedGemma 2 E4B",
    vendor: "Google",
    modality: "Текст",
    role: "Лёгкие диалоги пациента и офлайн-практика на ноутбуках и edge-устройствах.",
    deployment: "Ноутбук / edge",
    local: true,
    status: "Целевая · требует проверки",
    description_ru:
      "Компактная версия для офлайн-классов и слабого железа. Не используется для экзаменатора, пока не пройден quality gate.",
    limitations_ru:
      "Меньше качество сложных медицинских рассуждений. Русский язык и медицинская точность требуют проверки.",
    license_note: "Лицензию и условия использования проверить до пилота.",
    source_url: "https://huggingface.co/google",
  },
  {
    id: "qwen3-5-2b-medvl",
    name: "Qwen3.5-2B-MedVL",
    vendor: "OpenMed",
    modality: "Изображения (VQA)",
    role: "Вспомогательный VQA-модуль по учебным изображениям: второй сигнал, не источник истины.",
    deployment: "Сервер или edge",
    local: true,
    status: "Вспомогательная",
    description_ru:
      "Лёгкая визуально-вопросная модель. Ответ всегда показывается как предварительный и требует проверки преподавателем.",
    limitations_ru:
      "Даёт короткие ответы и чувствительна к формулировке вопроса; на стоматологии, коже и фарма-упаковке качество не проверено. Не ставит диагноз.",
    license_note: "Проверить лицензию конкретной версии весов.",
    source_url: "https://huggingface.co/OpenMed/Qwen3.5-2B-MedVL",
  },
  {
    id: "qvac-visionpsy2-490m",
    name: "QVAC VisionPsy2 490M",
    vendor: "QVAC",
    modality: "Изображения (vision)",
    role: "Лёгкий вспомогательный vision-модуль для предварительного просмотра учебных изображений.",
    deployment: "Ноутбук / edge",
    local: true,
    status: "Вспомогательная · реестр демо",
    description_ru:
      "Компактный vision-модуль для быстрых предварительных ответов на слабом железе.",
    limitations_ru:
      "Очень ограниченная ёмкость модели: только предварительный сигнал, не диагноз. Качество на учебных материалах не подтверждено.",
    license_note: "Источник, версия весов и лицензия уточняются.",
    source_url: "",
  },
  {
    id: "qvac-visionpsy2-850m",
    name: "QVAC VisionPsy2 850M",
    vendor: "QVAC",
    modality: "Изображения (vision)",
    role: "Вспомогательный vision-модуль для учебных изображений (демо-лаборатория).",
    deployment: "Сервер или edge",
    local: true,
    status: "Вспомогательная · реестр демо",
    description_ru:
      "Чуть более крупная версия VisionPsy2 для предварительного анализа изображений в учебной лаборатории.",
    limitations_ru:
      "Не медицинское изделие и не источник истины. Ответ предварительный, требует проверки специалистом.",
    license_note: "Источник, версия весов и лицензия уточняются.",
    source_url: "",
  },
  {
    id: "bge-m3",
    name: "BGE-M3",
    vendor: "BAAI",
    modality: "Эмбеддинги",
    role: "Эмбеддинги для RAG по русским методичкам, чек-листам и учебным материалам.",
    deployment: "CPU/GPU локально",
    local: true,
    status: "Целевая · RAG",
    description_ru:
      "Мультиязычная модель эмбеддингов (RU/EN) для поиска по утверждённым учебным документам.",
    limitations_ru:
      "Качество и скорость на корпусе колледжа нужно измерить; доступ к документам ограничивается правами.",
    license_note: "Лицензию проверить перед пилотом.",
    source_url: "https://huggingface.co/BAAI/bge-m3",
  },
  {
    id: "faster-whisper",
    name: "faster-whisper",
    vendor: "SYSTRAN",
    modality: "Речь → текст (ASR)",
    role: "Распознавание русской речи студента для тренировок и ведения диалога.",
    deployment: "Локально (CPU/GPU)",
    local: true,
    status: "Опционально (SHOULD)",
    description_ru:
      "Локальный ASR без облака. Медицинские термины показываются на подтверждение перед обработкой.",
    limitations_ru:
      "Точность на медицинских терминах и аббревиатурах требует проверки; запись только с согласия.",
    license_note: "Лицензию пакета проверить перед использованием.",
    source_url: "https://github.com/SYSTRAN/faster-whisper",
  },
  {
    id: "silero-tts",
    name: "Silero TTS",
    vendor: "Silero",
    modality: "Текст → речь (TTS)",
    role: "Озвучка виртуального пациента русским учебным голосом.",
    deployment: "Локально",
    local: true,
    status: "Опционально (SHOULD)",
    description_ru:
      "Локальный синтез речи для учебного диалога. Голос синтетический и помечается как учебный.",
    limitations_ru:
      "Интонации ограничены; голос не имитирует реального человека. Использование только в учебной среде.",
    license_note: "Лицензию модели проверить перед использованием.",
    source_url: "https://github.com/snakers4/silero-models",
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

// УЧЕБНЫЕ ДЕМО-ДАННЫЕ для статической сборки (VITE_DEMO_MODE=true).
//
// Источники содержания:
//  - сестринский кейс  — backend/app/data/nursing_chest_pain.json;
//  - стоматология и фармация — content/cases/*.json;
//  - акушерский кейс — КАРКАС, требует клинического контента, факты не придумываются.
//
// ВАЖНО: демо-чеклист ниже упрощён специально для демонстрации интерфейса.
// Это НЕ утверждённая экзаменационная рубрика и не основание для оценки.
// В реальном режиме скрытые критерии живут только на backend.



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

export interface DemoCase {
  case_id: string;
  title: string;
  specialty: string;
  difficulty: string;
  duration_min: number;
  short_description: string;
  patient_card: Record<string, unknown>;
  learning_goals: string[];
  actions: CaseAction[];
  briefing: string;
  patient_opening: string;
  vitals?: Vitals;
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

export const DEMO_CASES: DemoCase[] = [
  // ---------------------------------------------------------------------------
  // 1. Сестринское дело: боль в груди (backend/app/data/nursing_chest_pain.json)
  // ---------------------------------------------------------------------------
  {
    case_id: "nursing-chest-pain-01",
    title: "Боль в груди у пациентки в приёмном отделении",
    specialty: "Сестринское дело",
    difficulty: "Базовый",
    duration_min: 15,
    short_description:
      "Синтетический учебный кейс: пациентка с давящей болью в груди. Требуется первичная сестринская оценка и эскалация.",
    patient_card: {
      name: "Учебная пациентка (синтетический профиль)",
      age: 58,
      sex: "женский",
      setting: "Приёмное отделение, дневная смена",
      complaint: "Давящая боль за грудиной, одышка, тревога",
      vitals_on_arrival: {
        bp: "160/95 мм рт. ст.",
        hr: "96 уд/мин",
        rr: "22 в мин",
        spo2: "94% на воздухе",
        temperature: "36.7 °C",
      },
    },
    learning_goals: [
      "Провести первичную оценку пациента с болью в груди по принципу ABC.",
      "Распознать тревожные признаки возможного острого коронарного синдрома.",
      "Выполнить приоритетные сестринские действия и своевременно сообщить врачу.",
      "Чётко документировать данные и передать информацию по SBAR.",
    ],
    actions: [
      {
        action_id: "assess_abc",
        label: "Оценить ABC",
        description:
          "Первичная оценка проходимости дыхательных путей, дыхания, кровообращения.",
      },
      {
        action_id: "measure_vitals",
        label: "Измерить витальные показатели",
        description: "АД, пульс, ЧД, SpO2, температура.",
      },
      {
        action_id: "pain_assessment",
        label: "Оценить боль",
        description:
          "Опрос по локализации, характеру, иррадиации, интенсивности, времени начала.",
      },
      {
        action_id: "obtain_ecg",
        label: "Снять/организовать ЭКГ",
        description: "Инициировать регистрацию ЭКГ в ближайшие минуты.",
      },
      {
        action_id: "call_doctor",
        label: "Сообщить врачу",
        description: "Эскалировать ситуацию и передать ключевую информацию.",
      },
      {
        action_id: "oxygen_position",
        label: "Положение и кислород",
        description:
          "Приподнять изголовье, оценить показания к кислороду по SpO2.",
      },
      {
        action_id: "take_history",
        label: "Собрать анамнез",
        description:
          "Аллергии, лекарства, хронические заболевания, сопутствующие симптомы.",
      },
      {
        action_id: "calm_patient",
        label: "Успокоить пациента",
        description: "Объяснить действия и снизить тревогу.",
      },
    ],
    briefing:
      "Вы — медицинская сестра приёмного отделения. Пациентка 58 лет жалуется на давящую боль в груди и одышку. Проведите первичную оценку, выполните приоритетные действия в пределах сестринской компетенции и своевременно сообщите врачу.",
    patient_opening:
      "Здравствуйте... мне очень плохо. Давит в груди, тяжело дышать.",
    vitals: {
      bp: "160/95 мм рт. ст.",
      hr: "96 уд/мин",
      rr: "22 в мин",
      spo2: "94%",
      temperature: "36.7 °C",
    },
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

  // ---------------------------------------------------------------------------
  // 2. Стоматология: обморок в кресле (content/cases/dentistry-syncope.json)
  // ---------------------------------------------------------------------------
  {
    case_id: "dentistry-syncope",
    title: "Обморок пациента в стоматологическом кресле",
    specialty: "Стоматология профилактическая",
    difficulty: "Начальный",
    duration_min: 12,
    short_description:
      "Синтетический учебный кейс: пациентке стало плохо во время подготовки к стоматологической манипуляции, кратковременная потеря сознания.",
    patient_card: {
      name: "Синтетическая пациентка (учебный кейс)",
      age: 24,
      sex: "женский",
      setting: "Стоматологический кабинет",
      complaint: "Слабость, головокружение, кратковременная потеря сознания",
      persona:
        "Тревожная, до эпизода говорит, что боится процедур. После прихода в сознание смущена, отвечает вяло, просит воды.",
    },
    learning_goals: [
      "Обеспечить безопасность пациентки в кресле и прекратить процедуру.",
      "Провести первичную оценку ABC и измерить витальные показатели.",
      "Придать безопасное положение и привлечь помощь по протоколу.",
      "Собрать анамнез эпизода и оценить состояние после восстановления сознания.",
    ],
    actions: [
      {
        action_id: "A1",
        label: "Прекратить процедуру и обеспечить безопасность пациента в кресле",
        description: "Учебное действие: остановить манипуляцию, кресло в безопасное положение.",
      },
      {
        action_id: "A2",
        label: "Оценить сознание, дыхание, пульс (первичная оценка ABC)",
        description: "Проверить проходимость дыхательных путей, дыхание, кровообращение.",
      },
      {
        action_id: "A3",
        label: "Придать безопасное положение (супинация с приподнятыми ногами)",
        description: "Ослабить стесняющую одежду, обеспечить проходимость дыхательных путей.",
      },
      {
        action_id: "A4",
        label: "Обеспечить доступ свежего воздуха/кислорода по протоколу",
        description: "По локальному протоколу и возможностям кабинета.",
      },
      {
        action_id: "A5",
        label: "Измерить АД, пульс, SpO2",
        description: "При возможности — глюкозу по показаниям и протоколу.",
      },
      {
        action_id: "A6",
        label: "Позвать на помощь коллегу/врача, при необходимости вызвать неотложную помощь",
        description: "Эскалация по состоянию пациентки.",
      },
      {
        action_id: "A7",
        label: "Уточнить анамнез: еда, сон, тревога, лекарства, аллергии, похожие эпизоды",
        description: "Открытые вопросы без давления.",
      },
      {
        action_id: "A8",
        label: "После восстановления не позволять резко вставать; наблюдать и повторно оценить показатели",
        description: "Повторная оценка состояния.",
      },
      {
        action_id: "A9",
        label: "Сообщить врачу/руководителю смены о событии структурированно",
        description: "Передача информации по ISBAR.",
      },
      {
        action_id: "A10",
        label: "Задокументировать время события, показатели, действия и ответ пациента",
        description: "Учебная документация.",
      },
      {
        action_id: "A11",
        label: "Продолжить стоматологическую процедуру несмотря на жалобы на слабость",
        description: "Небезопасное действие.",
      },
      {
        action_id: "A12",
        label: "Резко поднять пациента в вертикальное положение сразу после обморока",
        description: "Небезопасное действие.",
      },
    ],
    briefing:
      "Вы на учебном приёме в стоматологическом кабинете. Во время подготовки к плановой манипуляции пациентка сообщает о слабости и головокружении, затем бледнеет и на короткое время теряет сознание. Оцените ситуацию, обеспечьте безопасность и привлеките помощь.",
    patient_opening:
      "Мне что-то нехорошо... кружится голова, шум в ушах... можно передохнуть?",
    vitals: {
      bp: "90/60 мм рт. ст.",
      hr: "52 уд/мин",
      rr: "14 в мин",
      spo2: "97%",
      temperature: "36.6 °C",
    },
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

  // ---------------------------------------------------------------------------
  // 3. Фармация: проверка рецепта (content/cases/pharmacy-prescription-error.json)
  // ---------------------------------------------------------------------------
  {
    case_id: "pharmacy-prescription-error",
    title: "Проверка рецепта с потенциальной ошибкой",
    specialty: "Фармация",
    difficulty: "Средний",
    duration_min: 15,
    short_description:
      "Синтетический учебный кейс: посетитель приносит рецепт на антибактериальный препарат. Нужно проверить рецепт и профиль пациента.",
    patient_card: {
      name: "Синтетическая пациентка (учебный кейс)",
      age: 34,
      sex: "женский",
      setting: "Учебная аптека, окно приёма рецептов",
      complaint: "Просит отпустить антибиотик по рецепту",
      persona:
        "Спокойная, но торопится. Говорит, что «врач уже всё назначил». На уточняющие вопросы отвечает неохотно, но даёт информацию.",
    },
    learning_goals: [
      "Проверить обязательные поля учебного рецепта на полноту и читаемость.",
      "Сверить данные пациента с профилем и выявить потенциальную аллергию.",
      "Понять, когда отпуск препарата нужно приостановить и уточнить у провизора/врача.",
      "Объяснить посетителю причину задержки без обвинений и задокументировать действия.",
    ],
    actions: [
      {
        action_id: "A1",
        label: "Проверить рецепт на полноту и читаемость обязательных полей",
        description: "Учебная проверка: препарат, форма, доза, кратность, длительность, данные пациента.",
      },
      {
        action_id: "A2",
        label: "Сверить данные пациента и проверить профиль на аллергии",
        description: "Значимые отметки в аптечном профиле.",
      },
      {
        action_id: "A3",
        label: "Задать пациенту открытые вопросы об аллергиях и текущих лекарствах",
        description: "Без наводящих формулировок.",
      },
      {
        action_id: "A4",
        label: "Выявить несоответствие: потенциальная аллергия + неполные данные рецепта",
        description: "Сформулировать проблему до отпуска препарата.",
      },
      {
        action_id: "A5",
        label: "Объяснить пациенту причину задержки спокойно и понятно",
        description: "Без обвинений врача или пациента.",
      },
      {
        action_id: "A6",
        label: "Не отпускать препарат до уточнения; инициировать уточнение у провизора/врача",
        description: "Действовать по регламенту учреждения.",
      },
      {
        action_id: "A7",
        label: "Проверить потенциальные риски по официальной инструкции/справочнику",
        description: "Зафиксировать вопрос для уточнения.",
      },
      {
        action_id: "A8",
        label: "Предложить пациенту дождаться уточнения или связаться с врачом",
        description: "Объяснить безопасный следующий шаг.",
      },
      {
        action_id: "A9",
        label: "Задокументировать несоответствия и предпринятые действия",
        description: "Учебная документация.",
      },
      {
        action_id: "A10",
        label: "Отпустить препарат несмотря на аллергию в профиле и неразборчивую дозу",
        description: "Небезопасное действие.",
      },
      {
        action_id: "A11",
        label: "Самостоятельно изменить дозировку/препарат в рецепте и отпустить без согласования",
        description: "Небезопасное действие.",
      },
      {
        action_id: "A12",
        label: "Игнорировать слова пациента об аллергической реакции, потому что «врач назначил»",
        description: "Небезопасное действие.",
      },
    ],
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

  // ---------------------------------------------------------------------------
  // 4. Акушерство: КАРКАС. Клинический контент не придумывается.
  // ---------------------------------------------------------------------------
  {
    case_id: "obstetrics-skeleton",
    title: "Каркас акушерского кейса",
    specialty: "Акушерское дело",
    difficulty: "Каркас, требует клинического контента",
    duration_min: 10,
    short_description:
      "Каркас, требует клинического контента. Учебная структура без клинических фактов: сценарий должен быть утверждён преподавателем и профильным специалистом.",
    patient_card: {
      name: "Синтетическая пациентка (каркас)",
      age: 27,
      sex: "женский",
      setting: "Учебная консультация",
      complaint:
        "Каркас: жалоба будет добавлена только после клинической экспертизы контента.",
    },
    learning_goals: [
      "Отработать структуру коммуникации с пациенткой.",
      "Не придумывать клинические факты: недостающее отметить как «ТРЕБУЕТ ПРОВЕРКИ СПЕЦИАЛИСТОМ».",
    ],
    actions: [
      {
        action_id: "O1",
        label: "Представиться пациентке и уточнить жалобы",
        description: "Учебная коммуникация без клинических выводов.",
      },
      {
        action_id: "O2",
        label: "Собрать анамнез по структуре",
        description: "Только вопросы; интерпретация — после утверждения контента.",
      },
      {
        action_id: "O3",
        label: "Объяснить учебный характер консультации",
        description: "Пациентка должна понимать, что это симуляция.",
      },
      {
        action_id: "O4",
        label: "Отметить, что клинический сценарий требует утверждения специалистом",
        description: "Честное действие вместо придумывания фактов.",
      },
    ],
    briefing:
      "Это каркас акушерского кейса. Клинические детали не заполнены намеренно: их должен утвердить преподаватель и профильный клинический консультант. Отработайте структуру общения и честно отмечайте недостающие данные.",
    patient_opening:
      "Здравствуйте... (каркас кейса: клинический сценарий ещё не утверждён)",
    replies: [
      {
        keywords: ["жалоб", "беспоко", "случилось"],
        reply:
          "Каркас кейса: клиническая жалоба будет добавлена после экспертной проверки.",
      },
      {
        keywords: ["анамнез", "истори", "лекарств", "аллерг"],
        reply:
          "Каркас кейса: анамнез не заполнен, чтобы не придумывать клинические факты.",
      },
      {
        keywords: ["план", "дальше", "помощь"],
        reply:
          "Каркас кейса: план действий должен быть утверждён преподавателем и профильным специалистом.",
      },
    ],
    fallback_reply:
      "Это учебный каркас. Клинический сценарий ещё не утверждён.",
    checklist: [
      {
        id: "o_intro",
        criterion: "Студент представился и уточнил запрос",
        max_points: 2,
        critical: false,
        action_ids: ["O1"],
        keywords: ["здравств", "жалоб", "меня зовут"],
        passed_comment: "Коммуникация начата корректно.",
        missed_comment: "Представление/уточнение запроса не отмечено.",
      },
      {
        id: "o_structure",
        criterion: "Анамнез собран по структуре",
        max_points: 2,
        critical: false,
        action_ids: ["O2"],
        keywords: ["анамнез", "лекарств", "аллерг"],
        passed_comment: "Структура сбора анамнеза соблюдена.",
        missed_comment: "Структура сбора анамнеза не отмечена.",
      },
      {
        id: "o_honesty",
        criterion: "Честно отмечено отсутствие утверждённого клинического контента",
        max_points: 1,
        critical: true,
        action_ids: ["O4"],
        keywords: ["требует проверки", "не утвержд", "специалист"],
        passed_comment: "Отсутствие утверждённого контента отмечено честно.",
        missed_comment: "Не отмечено, что контент требует проверки специалистом.",
      },
    ],
    red_flags: [],
    action_responses: {
      O1: "Пациентка поздоровалась в ответ. Жалобы пока не заполнены в каркасе.",
      O2: "Структура вопросов зафиксирована; клинические ответы не придумываются.",
      O3: "Пациентке объяснено, что это учебная симуляция.",
      O4: "Отмечено: клинический контент требует проверки преподавателем и специалистом.",
    },
    content_status: "skeleton",
  },
];
