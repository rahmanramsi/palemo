import type { Reporter, TestCase, TestResult } from "@playwright/test/reporter";
import fs from "node:fs";
import path from "node:path";

import { summarizeError } from "./errors";
import { DIRS, OUT } from "./paths";

const staleRecordToleranceMs = 60_000;

function isRecordFromEarlierRun(rec: Record<string, unknown>, result: TestResult): boolean {
  return typeof rec.startedAt === "string" && Date.parse(rec.startedAt) < result.startTime.getTime() - staleRecordToleranceMs;
}

export default class JourneyReporter implements Reporter {
  onTestEnd(test: TestCase, result: TestResult): void {
    const project = test.parent.project()?.name ?? "unknown";
    const m = test.title.match(/^(J-[A-Z]+\d+[a-z]?)\b\s*[—–:-]?\s*(.*)$/);
    const id = m ? m[1]! : path.basename(test.location.file).replace(/\.spec\.ts$/, "");
    const rest = m ? m[2]!.trim() : test.title;
    const recFile = path.join(DIRS.records, `${id}-${project}.json`);
    fs.mkdirSync(DIRS.records, { recursive: true });
    let rec: Record<string, unknown>;
    try {
      rec = JSON.parse(fs.readFileSync(recFile, "utf8"));
      if (isRecordFromEarlierRun(rec, result)) throw new Error("stale");
    } catch {
      const status = result.status === "skipped" ? "skipped" : result.status === test.expectedStatus ? "passed" : "failed";
      rec = {
        id, title: rest, name: `${id} ${rest} (${project})`, file: test.location.file, project,
        width: null, height: null, role: "", account: null, status,
        message: result.error ? summarizeError(result.error.message ?? "") : null,
        failingStep: null, steps: [], mp4: null, screenshots: [], trace: null,
        startedAt: result.startTime.toISOString(), durationMs: result.duration,
      };
    }
    const teardownFailedAfterRecordedPass = result.status !== test.expectedStatus && result.status !== "skipped" && rec.status === "passed";
    if (teardownFailedAfterRecordedPass) {
      rec.status = "failed";
      rec.message = result.error ? summarizeError(result.error.message ?? "") : `status ${result.status}`;
    }
    const trace = result.attachments.find((a) => a.name === "trace" && a.path);
    if (trace?.path && fs.existsSync(trace.path)) {
      const dir = path.join(OUT, "traces");
      fs.mkdirSync(dir, { recursive: true });
      const dest = path.join(dir, `${id}-${project}.zip`);
      fs.copyFileSync(trace.path, dest);
      rec.trace = dest;
    }
    fs.writeFileSync(recFile, JSON.stringify(rec, null, 2));
  }
}
