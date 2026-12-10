export type DiagramTone = "primary" | "accent" | "info" | "danger" | "muted" | "success";

export interface DiagramPath {
  d: string; // SVG path в системе viewBox
  tone?: DiagramTone; // цвет обводки/заливки через currentColor
  fill?: boolean; // заливка полупрозрачным тоном
  dashed?: boolean;
  width?: number;
}

export interface DiagramLayer {
  id: string;
  label: string;
  hint?: string;
  paths: DiagramPath[];
}

export interface DiagramPoint {
  id: string;
  x: number;
  y: number; // координаты в viewBox
  label: string;
  short?: string;
  description: string;
  tone?: DiagramTone;
  layer?: string; // к какому слою относится
  requiresReview?: boolean;
}

export interface DiagramStep {
  id: string;
  title: string;
  text: string;
  focus?: string[];
} // focus = id точек

export interface DiagramSource {
  label: string;
  note?: string;
  url?: string;
}

export interface DiagramDoc {
  slug: string;
  title: string;
  subtitle: string;
  category: "nursing" | "dentistry" | "obstetrics" | "pharmacy" | "platform";
  specialtyLabel: string;
  version: string;
  reviewStatus: "requires_review" | "approved";
  reviewNote: string;
  viewBox: { w: number; h: number };
  legend: { label: string; tone: DiagramTone }[];
  layers: DiagramLayer[];
  points: DiagramPoint[];
  steps: DiagramStep[];
  sources: DiagramSource[];
  limitations: string[];
}

export type DiagramCategory = DiagramDoc["category"];
