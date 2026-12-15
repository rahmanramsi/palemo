import { defineConfig } from "@playwright/test";

import { BASE_URL } from "./lib/paths";

export default defineConfig({
  testDir: "./regression",
  outputDir: "./test-results/regression",
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: {
    baseURL: BASE_URL,
    locale: "en-US",
    timezoneId: "Asia/Makassar",
    browserName: "chromium",
    viewport: { width: 1280, height: 800 },
    trace: "retain-on-failure",
  },
});
