/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "true" включает демо-режим без backend (см. src/api/demo.ts). */
  readonly VITE_DEMO_MODE?: string;
  /** Базовый путь сборки, например "/praktikum-iyubip/" для GitHub Pages. */
  readonly VITE_BASE_PATH?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
