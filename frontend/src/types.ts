export type CaseSpecialty = "nursing" | "dentistry" | "pharmacy" | string;

export interface CaseSummary {
  id: string;
  title: string;
  specialty: CaseSpecialty;
  specialty_label?: string;
  description?: string;
  difficulty?: string;
  duration_minutes?: number;
}

export interface CaseDetail extends CaseSummary {
  briefing?: string;
  patient_name?: string;
  patient_age?: number;
  patient_complaint?: string;
  learning_goals?: string[];
  // Дополнительные поля карточки кейса, которые может вернуть backend.
  [key: string]: unknown;
}

export type MessageRole = "student" | "patient" | "system" | "mentor";

export interface Message {
  id: string;
  role: MessageRole;
  text: string;
  timestamp?: string;
}

export interface VitalSign {
  name: string;
  value: string;
  unit?: string;
}

export interface AvailableAction {
  id: string;
  label: string;
  description?: string;
}

export interface SessionState {
  id: string;
  case_id: string;
  status: "active" | "completed" | "error" | string;
  case_title?: string;
  patient_name?: string;
  messages: Message[];
  vitals?: VitalSign[];
  available_actions?: AvailableAction[];
  events?: TimelineEvent[];
  warning?: string;
}

export type ScoreStatus = "ok" | "missed" | "critical" | "needs_review";

export interface ScoreItem {
  id: string;
  criterion: string;
  status: ScoreStatus;
  comment?: string;
  evidence?: string;
}

export interface TimelineEvent {
  id: string;
  time?: string;
  label: string;
  kind?: "action" | "message" | "system" | "critical";
  details?: string;
}

export interface ScoreReport {
  session_id: string;
  case_id?: string;
  case_title?: string;
  status: "draft" | "approved" | string;
  summary?: string;
  score_items: ScoreItem[];
  timeline: TimelineEvent[];
  warnings?: string[];
  // Явная пометка: итог подтверждает преподаватель.
  requires_teacher_review: boolean;
}

export interface HealthStatus {
  status: string;
  mode?: string;
  [key: string]: unknown;
}

export interface ApiError {
  detail?: string;
  message?: string;
}
