// Реестр учебных схем атласа «ПрактикУМ».
// Каждая схема — отдельный модуль с DiagramDoc; страницы работают только с этим API.

import type { DiagramDoc } from "../types";
import { heartDiagram } from "./heart";
import { lungsDiagram } from "./lungs";
import { toothDiagram } from "./tooth";
import { pelvisDiagram } from "./pelvis";
import { prescriptionDiagram } from "./prescription";
import { platformDiagram } from "./platform";

export const DIAGRAMS: DiagramDoc[] = [
  heartDiagram,
  lungsDiagram,
  toothDiagram,
  pelvisDiagram,
  prescriptionDiagram,
  platformDiagram,
];

export const DIAGRAM_CATEGORIES: { id: DiagramDoc["category"]; label: string }[] = [
  { id: "nursing", label: "Сестринское дело" },
  { id: "dentistry", label: "Стоматология" },
  { id: "obstetrics", label: "Акушерское дело" },
  { id: "pharmacy", label: "Фармация" },
  { id: "platform", label: "Платформа" },
];

export function getDiagram(slug: string): DiagramDoc | undefined {
  return DIAGRAMS.find((diagram) => diagram.slug === slug);
}
