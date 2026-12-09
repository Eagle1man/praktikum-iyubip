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
