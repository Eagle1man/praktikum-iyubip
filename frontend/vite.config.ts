import { copyFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

// GitHub Pages отдаёт 404.html для неизвестных путей. Копия index.html
// позволяет открывать прямые ссылки вида /praktikum-iyubip/cases/... —
// React Router дальше разбирает путь сам.
function spaFallbackPlugin(): Plugin {
  return {
    name: "praktikum-spa-fallback",
    apply: "build",
    closeBundle() {
      const dist = resolve(process.cwd(), "dist");
      copyFileSync(resolve(dist, "index.html"), resolve(dist, "404.html"));
    },
  };
}

function manualChunks(id: string): string | undefined {
  const normalized = id.replace(/\\/g, "/");
  if (!normalized.includes("/node_modules/")) {
    // Атлас/3D-слой держим отдельным чанком, чтобы основной UI не тащил его сразу.
    if (normalized.includes("/src/atlas3d/") || normalized.includes("/src/atlas/")) {
      return "atlas";
    }
    return undefined;
  }
  // Three и связанные рендерные зависимости изолируем в lazy-чанк.
  if (
    normalized.includes("/node_modules/three/") ||
    normalized.includes("/node_modules/@react-three/")
  ) {
    return "three";
  }
  if (
    normalized.includes("/node_modules/react/") ||
    normalized.includes("/node_modules/react-dom/") ||
    normalized.includes("/node_modules/react-router")
  ) {
    return "react-vendor";
  }
  return "vendor";
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "");

  return {
    // По умолчанию корень; для GitHub Pages: VITE_BASE_PATH=/praktikum-iyubip/
    base: env.VITE_BASE_PATH || "/",
    plugins: [react(), spaFallbackPlugin()],
    build: {
      // Предупреждаем о тяжёлых чанках, но не скрываем проблему чрезмерным лимитом.
      chunkSizeWarningLimit: 900,
      rollupOptions: {
        output: {
          manualChunks,
        },
      },
    },
    server: {
      port: 3000,
      proxy: {
        "/api": {
          target: "http://127.0.0.1:8000",
          changeOrigin: true,
        },
      },
    },
  };
});
