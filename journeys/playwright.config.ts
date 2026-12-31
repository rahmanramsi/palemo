import { defineConfig } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

import { isHumanPace } from "./lib/pace";
import { BASE_URL, DIRS, OUT } from "./lib/paths";
import { claimPoolRunBeforeOutputIsCleaned, isPool, POOL_WORKERS } from "./lib/pool";

const singleWorkerSharingOneDbCopy = 1;
const oneDbCopyAndApiPerPoolWorker = POOL_WORKERS;
const videoRecordedByJourneyFixture = "off";
const groupsFile = new URL("./groups.json", import.meta.url);
const pausedJourneys = (JSON.parse(fs.readFileSync(groupsFile, "utf8")) as { paused: { id: string }[] }).paused;

claimPoolRunBeforeOutputIsCleaned();

export default defineConfig({
  testDir: "./specs",
  testIgnore: pausedJourneys.map(({ id }) => `**/${id}.spec.ts`),
  outputDir: isPool ? path.join(OUT, "test-results-pool") : DIRS.testResults,
  workers: isPool ? oneDbCopyAndApiPerPoolWorker : singleWorkerSharingOneDbCopy,
  fullyParallel: false,
  globalSetup: isPool ? "./lib/pool-setup.ts" : undefined,
  retries: 0,
  timeout: isHumanPace ? 900_000 : 300_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["json", { outputFile: `${OUT}/playwright-report.json` }], ["./lib/reporter.ts"]],
  use: {
    baseURL: BASE_URL,
    locale: "en-US",
    timezoneId: "Asia/Makassar",
    trace: "on",
    video: videoRecordedByJourneyFixture,
    screenshot: "off",
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    launchOptions: { slowMo: Number(process.env.SLOWMO ?? 0) },
  },
  projects: [
    {
      name: "desktop",
      use: { browserName: "chromium", viewport: { width: 1280, height: 800 } },
    },
    {
      name: "mobile",
      grep: /@mobile/,
      use: {
        browserName: "chromium",
        viewport: { width: 360, height: 780 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 2,
      },
    },
  ],
});
