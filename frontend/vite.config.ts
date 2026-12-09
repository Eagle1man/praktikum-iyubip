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

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "");

  return {
    // По умолчанию корень; для GitHub Pages: VITE_BASE_PATH=/praktikum-iyubip/
    base: env.VITE_BASE_PATH || "/",
    plugins: [react(), spaFallbackPlugin()],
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
