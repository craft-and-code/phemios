import { defineConfig } from "vite";
import solid from "vite-plugin-solid";
import { dependencyCredits } from "./scripts/dependency-credits.mjs";
import { devServerOptions } from "./scripts/development.mjs";

export default defineConfig({
  plugins: [solid()],
  define: { __PHEMIOS_DEPENDENCIES__: JSON.stringify(dependencyCredits()) },
  clearScreen: false,
  // Worker-only imports escape the initial crawl; discovering them on export reloads the WebView.
  optimizeDeps: { include: ["pdfkit", "pdfkit/output"] },
  server: {
    ...devServerOptions(),
    // Cargo/Tauri rebuilds must not trigger browser reloads through generated assets.
    watch: { ignored: ["**/target/**", "**/src-tauri/**", "**/dist-native/**"] },
  },
  build: { target: "es2022" },
});
