import type { DiagramDoc } from "../types";

export const platformDiagram: DiagramDoc = {
  slug: "platform",
  title: "Как работает ПрактикУМ",
  subtitle:
    "Учебная схема: от реплики студента до решения преподавателя",
  category: "platform",
  specialtyLabel: "Все специальности",
  version: "1.0",
  reviewStatus: "approved",
  reviewNote:
    "Схема отражает текущую архитектуру репозитория; обновляется вместе с кодом.",
  viewBox: { w: 1100, h: 720 },
  legend: [
    { label: "Конвейер обработки", tone: "primary" },
    { label: "Провайдеры и grounding", tone: "info" },
    { label: "Хранилища и аудит", tone: "accent" },
    { label: "Граница контура (без облака)", tone: "muted" },
  ],
  layers: [
    {
      id: "boundary",
      label: "Границы контура",
      hint: "Локальный контур развёртывания и запрет на внешнее облако.",
      paths: [
        // Рамка on-prem контура
        {
          d: "M 40 90 L 940 90 L 940 650 L 40 650 Z",
          tone: "muted",
          width: 2,
        },
        // Пунктирная граница «без облака» (вертикальный барьер)
        {
          d: "M 950 100 L 950 640",
          tone: "danger",
          dashed: true,
          width: 2,
        },
        // Зона внешнего облака (перечёркнутый прямоугольник)
        {
          d: "M 970 300 L 1080 300 L 1080 400 L 970 400 Z",
          tone: "danger",
          dashed: true,
          width: 1.5,
        },
        {
          d: "M 970 300 L 1080 400",
          tone: "danger",
          width: 1.5,
        },
        {
          d: "M 1080 300 L 970 400",
          tone: "danger",
          width: 1.5,
        },
      ],
    },
    {
      id: "pipeline",
      label: "Конвейер",
      hint: "Основной путь от реплики студента до решения преподавателя.",
      paths: [
        // B1 Студент (браузер)
        {
          d: "M 60 130 L 180 130 L 180 230 L 60 230 Z",
          tone: "primary",
          width: 2,
        },
        // B2 FastAPI: API
        {
          d: "M 220 130 L 340 130 L 340 230 L 220 230 Z",
          tone: "primary",
          width: 2,
        },
        // B3 Оркестратор кейса
        {
          d: "M 380 130 L 500 130 L 500 230 L 380 230 Z",
          tone: "primary",
          width: 2,
        },
        // B4 Проверка и черновик разбора
        {
          d: "M 540 130 L 700 130 L 700 230 L 540 230 Z",
          tone: "primary",
          width: 2,
        },
        // B5 Преподаватель: решение
        {
          d: "M 740 130 L 880 130 L 880 230 L 740 230 Z",
          tone: "primary",
          width: 2,
        },
        // Стрелка B1 -> B2
        { d: "M 180 180 L 220 180", tone: "primary", width: 2 },
        { d: "M 210 170 L 220 180 L 210 190 Z", tone: "primary", fill: true },
        // Стрелка B2 -> B3
        { d: "M 340 180 L 380 180", tone: "primary", width: 2 },
        { d: "M 370 170 L 380 180 L 370 190 Z", tone: "primary", fill: true },
        // Стрелка B3 -> B4
        { d: "M 500 180 L 540 180", tone: "primary", width: 2 },
        { d: "M 530 170 L 540 180 L 530 190 Z", tone: "primary", fill: true },
        // Стрелка B4 -> B5
        { d: "M 700 180 L 740 180", tone: "primary", width: 2 },
        { d: "M 730 170 L 740 180 L 730 190 Z", tone: "primary", fill: true },
      ],
    },
    {
      id: "providers",
      label: "Провайдеры моделей",
      hint: "Вызовы моделей и grounding через абстракции провайдеров.",
      paths: [
        // P1 LLM provider
        {
          d: "M 200 340 L 360 340 L 360 430 L 200 430 Z",
          tone: "info",
          width: 2,
        },
        // P2 Vision / ASR / TTS
        {
          d: "M 400 340 L 560 340 L 560 430 L 400 430 Z",
          tone: "info",
          width: 2,
        },
        // P3 Grounding
        {
          d: "M 600 340 L 760 340 L 760 430 L 600 430 Z",
          tone: "info",
          width: 2,
        },
        // Шина вниз от оркестратора (центр B3 = 440)
        { d: "M 440 230 L 440 300", tone: "info", width: 1.5 },
        // Горизонтальная шина
        { d: "M 280 300 L 680 300", tone: "info", width: 1.5 },
        // Спуск к P1 (центр 280)
        { d: "M 280 300 L 280 340", tone: "info", width: 1.5 },
        { d: "M 270 330 L 280 340 L 290 330 Z", tone: "info", fill: true },
        // Спуск к P2 (центр 480)
        { d: "M 480 300 L 480 340", tone: "info", width: 1.5 },
        { d: "M 470 330 L 480 340 L 490 330 Z", tone: "info", fill: true },
        // Спуск к P3 (центр 680)
        { d: "M 680 300 L 680 340", tone: "info", width: 1.5 },
        { d: "M 670 330 L 680 340 L 690 330 Z", tone: "info", fill: true },
        // Подъём от шины к блоку проверки/черновика (центр B4 = 620), обход через зазор
        { d: "M 580 300 L 580 260 L 620 260 L 620 230", tone: "info", width: 1.5 },
        { d: "M 610 240 L 620 230 L 630 240 Z", tone: "info", fill: true },
      ],
    },
    {
      id: "storage",
      label: "Хранилища и аудит",
      hint: "Данные сессий, материалы, реестр моделей и журнал аудита.",
      paths: [
        // S1 PostgreSQL / SQLite
        {
          d: "M 100 520 L 260 520 L 260 610 L 100 610 Z",
          tone: "accent",
          width: 2,
        },
        { d: "M 100 530 L 260 530", tone: "accent", width: 1 },
        // S2 MinIO
        {
          d: "M 300 520 L 460 520 L 460 610 L 300 610 Z",
          tone: "accent",
          width: 2,
        },
        { d: "M 300 530 L 460 530", tone: "accent", width: 1 },
        // S3 Реестр моделей
        {
          d: "M 500 520 L 640 520 L 640 610 L 500 610 Z",
          tone: "accent",
          width: 2,
        },
        { d: "M 500 530 L 640 530", tone: "accent", width: 1 },
        // S4 Аудит и метрики
        {
          d: "M 760 520 L 900 520 L 900 610 L 760 610 Z",
          tone: "accent",
          width: 2,
        },
        { d: "M 760 530 L 900 530", tone: "accent", width: 1 },
        // Соединитель B2 (API) -> S1 (БД): обход слева, чтобы не пересекать P1
        { d: "M 240 230 L 240 280 L 80 280 L 80 570 L 100 570", tone: "accent", width: 1.5 },
        { d: "M 90 560 L 100 570 L 90 580 Z", tone: "accent", fill: true },
        // Соединитель P2 (низ, x=440) -> S2 (центр 380)
        { d: "M 440 430 L 440 470 L 380 470 L 380 520", tone: "accent", width: 1.5 },
        { d: "M 370 510 L 380 520 L 390 510 Z", tone: "accent", fill: true },
        // Соединитель области провайдеров -> S3 (центр 570), с отступом от P2
        { d: "M 580 430 L 580 470 L 570 470 L 570 520", tone: "accent", width: 1.5 },
        { d: "M 560 510 L 570 520 L 580 510 Z", tone: "accent", fill: true },
        // Соединитель B5 (низ, x=810) -> S4 (центр 830)
        { d: "M 810 230 L 810 470 L 830 470 L 830 520", tone: "accent", width: 1.5 },
        { d: "M 820 510 L 830 520 L 840 510 Z", tone: "accent", fill: true },
      ],
    },
  ],
  points: [
    {
      id: "p-student",
      x: 120,
      y: 180,
      label: "Студент (браузер)",
      short: "Студент",
      description:
        "Веб-интерфейс на React/Vite: студент выбирает кейс, ведёт диалог и получает разбор. Данные не покидают локальный контур.",
      tone: "primary",
      layer: "pipeline",
      requiresReview: false,
    },
    {
      id: "p-api",
      x: 280,
      y: 180,
      label: "FastAPI: API",
      short: "API",
      description:
        "Бэкенд на FastAPI принимает запросы фронтенда, управляет сессиями и отдаёт состояние кейса. Никаких внешних облачных вызовов.",
      tone: "primary",
      layer: "pipeline",
      requiresReview: false,
    },
    {
      id: "p-orchestrator",
      x: 440,
      y: 180,
      label: "Оркестратор кейса",
      short: "Оркестратор",
      description:
        "Case Engine ведёт машину состояний, раскрывает факты по триггерам и фиксирует события. Решения принимаются по фактам кейса, а не по догадке модели.",
      tone: "primary",
      layer: "pipeline",
      requiresReview: false,
    },
    {
      id: "p-llm",
      x: 280,
      y: 390,
      label: "Провайдер LLM (mock / реальная модель)",
      short: "LLM",
      description:
        "Интерфейс LLMProvider: в разработке — детерминированный mock без GPU, в контуре — локальная модель через Ollama/vLLM. Переключение только через .env.",
      tone: "info",
      layer: "providers",
      requiresReview: false,
    },
    {
      id: "p-vision-asr-tts",
      x: 480,
      y: 390,
      label: "Провайдеры vision / ASR / TTS",
      short: "Vision/ASR/TTS",
      description:
        "Отдельные интерфейсы VisionProvider и (позже) ASR/TTS: анализ изображений, речь и озвучка. В MVP заглушки; реальные адаптеры подключаются без изменения логики кейса.",
      tone: "info",
      layer: "providers",
      requiresReview: false,
    },
    {
      id: "p-grounding",
      x: 680,
      y: 390,
      label: "Grounding: факты кейса и глоссарий",
      short: "Grounding",
      description:
        "Ответ модели опирается на fact_sheet кейса и глоссарий; факты раскрываются только по триггерам. Нет данных в источнике — система не должна додумывать.",
      tone: "info",
      layer: "providers",
      requiresReview: false,
    },
    {
      id: "p-verify",
      x: 620,
      y: 180,
      label: "Проверка и черновик разбора",
      short: "Проверка",
      description:
        "Сервис разбора сверяет действия с чек-листом и rubric, помечает критические ошибки и формирует черновик с маркерами «ТРЕБУЕТ ПРОВЕРКИ» там, где нет опоры.",
      tone: "primary",
      layer: "pipeline",
      requiresReview: false,
    },
    {
      id: "p-teacher",
      x: 810,
      y: 180,
      label: "Преподаватель: решение",
      short: "Преподаватель",
      description:
        "Преподаватель просматривает черновик разбора и принимает решение. Система не выставляет итоговую оценку и не заменяет преподавателя (human-in-the-loop).",
      tone: "accent",
      layer: "pipeline",
      requiresReview: false,
    },
    {
      id: "p-db",
      x: 180,
      y: 570,
      label: "PostgreSQL / SQLite",
      short: "БД",
      description:
        "Хранение кейсов, сессий, событий и оценок. SQLite для локальной разработки (MVP), PostgreSQL + pgvector — целевой вариант для пилота.",
      tone: "accent",
      layer: "storage",
      requiresReview: false,
    },
    {
      id: "p-minio",
      x: 380,
      y: 570,
      label: "MinIO: учебные материалы",
      short: "MinIO",
      description:
        "Локальное хранилище учебных материалов и артефактов (S3-совместимое). Развёртывается on-prem, без передачи данных во внешние сервисы.",
      tone: "accent",
      layer: "storage",
      requiresReview: false,
    },
    {
      id: "p-registry",
      x: 570,
      y: 570,
      label: "Реестр моделей",
      short: "Реестр",
      description:
        "Конфигурация доступных моделей и провайдеров (имя, режим, endpoint). Позволяет переключать mock/real без правок бизнес-логики.",
      tone: "accent",
      layer: "storage",
      requiresReview: false,
    },
    {
      id: "p-audit",
      x: 830,
      y: 570,
      label: "Аудит и метрики",
      short: "Аудит",
      description:
        "Журнал событий сессии (session_events), таймстемпы и метаданные без PII. Нужен для разбора, воспроизводимости и контроля качества.",
      tone: "accent",
      layer: "storage",
      requiresReview: false,
    },
  ],
  steps: [
    {
      id: "s1",
      title: "Реплика студента",
      text: "Студент в браузере отправляет сообщение или действие; запрос приходит в FastAPI и привязывается к сессии кейса.",
      focus: ["p-student", "p-api"],
    },
    {
      id: "s2",
      title: "Контекст и факты кейса",
      text: "Оркестратор обновляет состояние, раскрывает факты из fact_sheet по триггерам и собирает допустимый контекст (grounding).",
      focus: ["p-orchestrator", "p-grounding", "p-db"],
    },
    {
      id: "s3",
      title: "Генерация через провайдер",
      text: "Оркестратор вызывает LLM-провайдер (mock или локальная модель) и при необходимости vision/ASR/TTS; выбор провайдера задаётся конфигурацией.",
      focus: ["p-orchestrator", "p-llm", "p-vision-asr-tts", "p-registry"],
    },
    {
      id: "s4",
      title: "Проверка и маркеры «ТРЕБУЕТ ПРОВЕРКИ»",
      text: "Ответ и действия сверяются с фактами и правилами кейса; неподтверждённое помечается маркером «ТРЕБУЕТ ПРОВЕРКИ», критические ошибки фиксируются.",
      focus: ["p-verify", "p-grounding", "p-audit"],
    },
    {
      id: "s5",
      title: "Черновик разбора",
      text: "Формируется черновик debrief: что сделано, что пропущено, опора на чек-лист и rubric. Это подсказка, а не итоговая оценка.",
      focus: ["p-verify", "p-api", "p-student"],
    },
    {
      id: "s6",
      title: "Решение преподавателя",
      text: "Преподаватель просматривает черновик и принимает решение. Финальное слово — за человеком, система остаётся в локальном контуре.",
      focus: ["p-teacher", "p-audit", "p-student"],
    },
  ],
  sources: [
    {
      label: "docs/architecture.md",
      note: "архитектура репозитория",
    },
    {
      label: "README.md",
      note: "принципы и статус",
    },
    {
      label: "docs/PRINCIPLES.md",
      note: "human-in-the-loop",
    },
  ],
  limitations: [
    "Схема упрощена: показывает основной поток MVP и не отражает все внутренние модули и очереди.",
    "Реальные адаптеры моделей не подключены: в текущем состоянии используется mock-режим (LLM/Vision/Embedding), без GPU.",
    "Клинический контур выключен; платформа учебная и не используется для реальной диагностики или лечения.",
    "Не заменяет преподавателя: разбор и оценки — черновик для проверки человеком (human-in-the-loop).",
    "Состав провайдеров (vision/ASR/TTS) и целевое хранилище (PostgreSQL+pgvector, MinIO) показаны как направление; в MVP фактически работают SQLite и mock.",
  ],
};






