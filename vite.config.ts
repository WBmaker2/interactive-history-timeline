import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  base: "/interactive-history-timeline/",
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    pool: "vmThreads",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"]
  }
});
