import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: "http://127.0.0.1:4179",
    channel: "chrome",
    viewport: { width: 1280, height: 800 },
  },
  webServer: {
    command: "npx vite --host 127.0.0.1 --port 4179",
    port: 4179,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
