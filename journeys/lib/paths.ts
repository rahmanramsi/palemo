import os from "node:os";
import path from "node:path";

export const DEFAULT_OUT = path.join(os.homedir(), ".cache", "palemo-journeys");
export const OUT = process.env.JOURNEYS_OUT || DEFAULT_OUT;
export const BASE_URL = process.env.JOURNEYS_BASE_URL ?? "http://localhost:8098";
export const FFMPEG = process.env.FFMPEG ?? "/opt/homebrew/bin/ffmpeg";
export const DIRS = {
  videos: path.join(OUT, "videos"),
  shots: path.join(OUT, "shots"),
  records: path.join(OUT, "records"),
  raw: path.join(OUT, "raw-webm"),
  testResults: process.env.JOURNEYS_TEST_RESULTS ?? path.join(OUT, "test-results"),
};
