// Контракт 3D-модуля атласа.
//
// Здесь только типы: их импортируют и модели, и движок, и компонент просмотра.
// Никаких рантайм-зависимостей, чтобы файл можно было читать без three.js.
//
// Правило проекта: модель — стилизованная учебная схема, а не данные пациента.
// Поэтому у каждой модели есть подпись «учебная» и требование проверки.

import type * as THREE from "three";

export type Vec3 = readonly [number, number, number];

export interface Anchor3D {
  id: string;
  /** Русское название структуры. */
  label: string;
  /** Пояснение в одну строку. Без клинических норм и дозировок. */
  description: string;
  /** Точка в локальных координатах модели (центр модели — начало координат). */
  position: Vec3;
  /** Материал не подтверждён методистом. */
  requiresReview?: boolean;
}

export interface Cutaway3D {
  /** Нормаль плоскости разреза. */
  normal: Vec3;
  /** Смещение плоскости от центра модели. */
  constant: number;
}

export interface Model3D {
  id: string;
  /** Название модели для интерфейса. */
  title: string;
  /** Собирает группу; вызывается один раз при инициализации сцены. */
  build: () => THREE.Group;
  anchors: readonly Anchor3D[];
  /** Расстояние камеры по умолчанию (в единицах сцены). */
  cameraDistance: number;
  /** Ближняя и дальняя плоскости; подбираются под масштаб модели. */
  near?: number;
  far?: number;
  /** Режим «в разрезе»: если задан, в интерфейсе появляется переключатель. */
  cutaway?: Cutaway3D;
  /** Ограничения модели, показываются под сценой. */
  limitations: readonly string[];
}

/** Результат проекции точки модели на экран. */
export interface ProjectedAnchor {
  id: string;
  x: number;
  y: number;
  /** Точка обращена к камере: на обратной стороне подпись скрываем. */
  visible: boolean;
}

export interface SceneHandle {
  /** Включить/выключить разрез плоскостью. */
  setCutaway(enabled: boolean): void;
  /** Автовращение; по умолчанию выключено. */
  setAutoRotate(enabled: boolean): void;
  /** Вернуть камеру в исходное положение. */
  resetView(): void;
  /** Спроецировать все опорные точки на экран за текущий кадр. */
  projectAnchors(): ProjectedAnchor[];
  /** Выбрать точку (подсветка). */
  setActiveAnchor(id: string | null): void;
  /** Освободить ресурсы: рендерер, геометрии, материалы, слушатели. */
  dispose(): void;
}

export interface SceneOptions {
  /** Отключить автовращение и анимацию (prefers-reduced-motion). */
  reducedMotion?: boolean;
}
