import fs from "node:fs";
import path from "node:path";
import { DEFAULT_OUT } from "./paths";

export const POOL_MAX_WORKERS = 6;
export const POOL_BASE_PORT = 8100;
export const POOL_LOCK = process.env.JOURNEYS_LOCK || path.join(DEFAULT_OUT, ".run.lock");
export const POOL_RUN_LOCK = `${POOL_LOCK}.active`;

function poolWorkersFromEnv(): number {
  const raw = process.env.JOURNEY_WORKERS?.trim();
  if (!raw) return 0;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > POOL_MAX_WORKERS) {
    throw new Error(`JOURNEY_WORKERS must be an integer from 1 to ${POOL_MAX_WORKERS}, got "${raw}"`);
  }
  return n;
}

export const POOL_WORKERS = poolWorkersFromEnv();
export const isPool = POOL_WORKERS > 0;
const lockPollMs = 5_000;
const thread = process.env.BB_THREAD_ID?.trim() || "manual";

export function poolBaseURL(parallelIndex: number): string {
  return `http://localhost:${POOL_BASE_PORT + parallelIndex}`;
}

export type LockInfo = Record<string, string>;

export function readLock(file: string): LockInfo | null {
  try {
    const info: LockInfo = {};
    for (const line of fs.readFileSync(file, "utf8").split("\n")) {
      const at = line.indexOf("=");
      if (at > 0) info[line.slice(0, at)] = line.slice(at + 1);
    }
    return info;
  } catch {
    return null;
  }
}

export function isAlive(pid: string | undefined): boolean {
  const n = Number(pid);
  if (!Number.isInteger(n) || n <= 0) return false;
  try {
    process.kill(n, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

export function describeLock(info: LockInfo): string {
  return `thread ${info.thread ?? "?"}, pid ${info.pid ?? "?"}, started ${info.started ?? "?"}`;
}

export function writeLockExclusive(file: string, info: LockInfo): boolean {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const body = Object.entries(info).map(([k, v]) => `${k}=${v}`).join("\n") + "\n";
  try {
    fs.writeFileSync(file, body, { flag: "wx" });
    return true;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw e;
  }
}

function sleepSync(ms: number) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function assertPoolOwnedByThisThread() {
  const owner = readLock(POOL_LOCK);
  if (!owner) throw new Error(`journey pool is not up (no ${POOL_LOCK}); run scripts/pool.sh up ${POOL_WORKERS}`);
  if (owner.thread !== thread) {
    throw new Error(`journey pool belongs to another run (${describeLock(owner)}); wait for scripts/pool.sh down there`);
  }
  if (Number(owner.workers) < POOL_WORKERS) {
    throw new Error(`journey pool has ${owner.workers} workers, JOURNEY_WORKERS=${POOL_WORKERS}; run scripts/pool.sh up ${POOL_WORKERS}`);
  }
}

export function claimPoolRunBeforeOutputIsCleaned() {
  const isWorkerProcess = process.env.TEST_WORKER_INDEX !== undefined;
  if (!isPool || isWorkerProcess) return;
  assertPoolOwnedByThisThread();
  const deadline = Date.now() + Number(process.env.JOURNEY_LOCK_WAIT ?? 0) * 1000;
  const mine = { pid: String(process.pid), thread, started: new Date().toISOString(), workers: String(POOL_WORKERS) };
  for (;;) {
    if (writeLockExclusive(POOL_RUN_LOCK, mine)) return;
    const held = readLock(POOL_RUN_LOCK);
    if (held?.pid === mine.pid) return;
    if (!held || !isAlive(held.pid)) {
      fs.rmSync(POOL_RUN_LOCK, { force: true });
      continue;
    }
    if (Date.now() >= deadline) {
      throw new Error(`another journey run is using the pool (${describeLock(held)}); set JOURNEY_LOCK_WAIT=SECONDS to wait`);
    }
    sleepSync(lockPollMs);
  }
}
