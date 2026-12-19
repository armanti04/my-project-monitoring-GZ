import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: {
    include: ["tests/**/*.test.ts"],
    testTimeout: 60000,
    hookTimeout: 120000,
    fileParallelism: false,
    globalSetup: ["tests/globalSetup.ts"],
    env: {
      DATABASE_URL: "file:../data/test.db",
      COMPANY_BIN: "123456789012",
      COMPANY_NAME: "ТОО «Тест»",
      OCR_ENABLED: "0",
      COLLECT_ENABLED: "0",
      TZ: "UTC",
    },
  },
});
