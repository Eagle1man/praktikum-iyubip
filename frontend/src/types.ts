// Контракты API «ПрактикУМ», согласованные с backend (FastAPI/Pydantic).
// Поля описаны в snake_case так, как их отдаёт сервер.

export type MessageRole = "student" | "patient" | "system" | "tutor" | "examiner";

export type SessionStatus = "briefing" | "active" | "debrief";

export interface ChatMessage {
  role: MessageRole;
  content: string;
}

export interface CaseSummary {
  case_id: string;
  title: string;
  specialty: string;
  difficulty: string;
  duration_min: number;
  short_description: string;
}

export interface CaseAction {
  action_id: string;
  label: string;
  description: string;
}

export interface CasePublic extends CaseSummary {
  patient_card: Record<string, unknown>;
  learning_goals: string[];
  actions: CaseAction[];
}

export interface Vitals {
  bp?: string | number;
  hr?: string | number;
  rr?: string | number;
  spo2?: string | number;
  temperature?: string | number;
}

export interface SessionActionLog {
  action_id: string;
  label: string;
  performed_at: string;
  note?: string | null;
}

export interface RedFlagEvent {
  flag_id: string;
  description: string;
  detected_at: string;
  source: string;
}

export interface SessionState {
  session_id: string;
  case_id: string;
  status: SessionStatus;
  started_at: string;
  updated_at: string;
  messages: ChatMessage[];
  actions_taken: SessionActionLog[];
  red_flags_triggered: RedFlagEvent[];
  /** Публичные действия, разрешённые на текущем шаге (поле добавляет backend). */
  available_actions?: CaseAction[];
  /** Видимые витальные показатели (поле добавляет backend). */
  vitals?: Vitals;
}

export interface ScoreItem {
  criterion: string;
  max_points: number;
  points: number;
  passed: boolean;
  comment: string;
  /** Ссылка на основание в сессии, если backend её передаёт. */
  evidence?: string;
}

export interface ScoreReport {
  session_id: string;
  case_id: string;
  total_points: number;
  max_points: number;
  items: ScoreItem[];
  summary: string;
  draft: boolean;
  draft_notice: string;
  generated_at: string;
}

export interface ModelInfo {
  id: string;
  name: string;
  vendor: string;
  modality: string;
  role: string;
  deployment: string;
  local: boolean;
  status: string;
  description_ru: string;
  limitations_ru: string;
  license_note: string;
  source_url: string;
}

export interface VisionResult {
  provider: string;
  model: string;
  answer: string;
  provisional: boolean;
  requires_verification: boolean;
  disclaimer: string;
  limitations: string[];
}

export interface HealthStatus {
  status: string;
  service: string;
  llm_provider: string;
  vision_provider?: string;
  mode: string;
  models_count?: number;
  edition?: string;
  clinic_enabled?: boolean;
}

// ---------------------------------------------------------------------------
// Слой 5. Учебный модуль «Автоматизация медицинской документации»
// Схема канонического контента: content/documentation/SCHEMA.md
// ---------------------------------------------------------------------------

export type DocumentationSetting =
  | "inpatient"
  | "outpatient"
  | "preventive"
  | "children"
  | "emergency"
  | "primary_care"
  | "statistics";

export type DocumentationClass = "A" | "B" | "C";

export interface DocumentationField {
  field: string;
  source: string;
  technique: string;
  human_role: string;
}

export interface DocumentationSection {
  title: string;
  fields: DocumentationField[];
}

export interface DocumentationForm {
  id: string;
  code: string;
  title: string;
  setting: DocumentationSetting;
  document_class: DocumentationClass;
  summary: string;
  automation: string[];
  residual_human_work: string[];
  sections: DocumentationSection[];
  requires_verification: boolean;
  source_note: string;
}

export interface DocumentationMeta {
  title: string;
  subtitle: string;
  disclaimer: string;
  source_note: string;
  requires_verification: boolean;
}

export interface DocumentationClassInfo {
  id: DocumentationClass;
  title: string;
  summary: string;
  automation: string;
  examples: string[];
}

export interface DocumentationLayer {
  n: number;
  title: string;
  summary: string;
  points: string[];
  requires_verification: boolean;
}

export type CodeModelDecision = "code" | "model" | "hybrid";

export interface CodeVsModelItem {
  task: string;
  decision: CodeModelDecision;
  decision_label: string;
  reason: string;
  detail: string;
}

export type StackTier = "минимум" | "стандарт" | "расширенный";

export interface StackCandidate {
  name: string;
  category: string;
  size: string;
  role: string;
  note: string;
  license_status: string;
  tier: StackTier;
  connected: boolean;
}

export interface HardwareProfile {
  id: "minimum" | "standard" | "extended";
  title: string;
  hardware: string;
  works: string[];
  audience: string;
}

export interface PriorityItem {
  rank: number;
  document: string;
  reason: string;
}

export interface RoadmapStage {
  stage: string;
  title: string;
  items: string[];
  requires_verification: boolean;
}

export interface RoleScenario {
  id: string;
  role: string;
  points: string[];
}

export interface DocumentationRisk {
  risk: string;
  essence: string;
  mitigation: string;
}

export interface SourceClaim {
  label: string;
  value: string;
  note: string;
}

export interface DocumentationMetrics {
  source_claims: SourceClaim[];
  recommended: string[];
}

export interface DocumentationFaqItem {
  question: string;
  answer: string;
}

export interface PipelineRecordField {
  name: string;
  value: string;
}

export interface PipelineForm {
  code: string;
  title: string;
  fields: string[];
  note: string;
}

export interface DocumentationPipeline {
  label: string;
  note: string;
  record: PipelineRecordField[];
  forms: PipelineForm[];
}

export interface DocumentationOverview {
  schema_version: number;
  meta: DocumentationMeta;
  classes: DocumentationClassInfo[];
  layers: DocumentationLayer[];
  code_vs_model: CodeVsModelItem[];
  stack: StackCandidate[];
  profiles: HardwareProfile[];
  priorities: PriorityItem[];
  roadmap: RoadmapStage[];
  roles: RoleScenario[];
  risks: DocumentationRisk[];
  metrics: DocumentationMetrics;
  faq: DocumentationFaqItem[];
  pipeline: DocumentationPipeline;
}

/** Ответ публичного API `/api/documentation` (и demo-режима). */
export interface DocumentationPayload {
  overview: DocumentationOverview;
  forms: DocumentationForm[];
}
