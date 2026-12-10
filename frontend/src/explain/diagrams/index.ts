// Реестр учебных схем атласа «ПрактикУМ».
//
// Здесь остались только неанатомические схемы. Анатомия переведена на реальные
// открытые медицинские иллюстрации (см. src/atlas/): самодельные рисунки сердца,
// лёгких, зуба и таза удалены, потому что выглядели как чертёж, а не как анатомия.

import type { DiagramDoc } from "../types";
import { prescriptionDiagram } from "./prescription";
import { platformDiagram } from "./platform";

export const DIAGRAMS: DiagramDoc[] = [prescriptionDiagram, platformDiagram];

export const DIAGRAM_CATEGORIES: { id: DiagramDoc["category"]; label: string }[] = [
  { id: "pharmacy", label: "Фармация" },
  { id: "platform", label: "Платформа" },
];

export function getDiagram(slug: string): DiagramDoc | undefined {
  return DIAGRAMS.find((diagram) => diagram.slug === slug);
}
