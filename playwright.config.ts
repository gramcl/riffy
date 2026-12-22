import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  use: { baseURL: "http://127.0.0.1:4173" },
  webServer: {
    command: "npm run build && npm start",
    env: { PORT: "4173", RIFFY_TEACHER: "mock" },
    url: "http://127.0.0.1:4173",
  },
});
