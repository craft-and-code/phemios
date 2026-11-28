import path from "node:path";
import type { StorybookConfig } from "storybook-solidjs-vite";

const config: StorybookConfig = {
  stories: ["../stories/**/*.stories.tsx"],
  framework: {
    name: "storybook-solidjs-vite",
    options: {
      builder: { viteConfigPath: path.resolve(import.meta.dirname, "../vite.config.ts") },
    },
  },
  staticDirs: [
    { from: "../fixtures/audio", to: "/audio-fixture" },
    { from: "../../../public/geography", to: "/geography" },
    { from: "../fixtures/mtv-player", to: "/mtv-fixture" },
  ],
  addons: ["@storybook/addon-docs"],
  // Serve metadata separately instead of blocking every preview transform on extraction.
  features: { experimentalDocgenServer: true },
  core: { disableTelemetry: true },
};
export default config;
