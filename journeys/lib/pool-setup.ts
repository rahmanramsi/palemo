import fs from "node:fs";

import { POOL_BASE_PORT, POOL_RUN_LOCK, POOL_WORKERS, readLock } from "./pool";

async function assertWorkersReady() {
  const down: number[] = [];
  for (let i = 0; i < POOL_WORKERS; i++) {
    const port = POOL_BASE_PORT + i;
    const ok = await fetch(`http://127.0.0.1:${port}/readyz`).then((r) => r.ok, () => false);
    if (!ok) down.push(port);
  }
  if (down.length) throw new Error(`journey pool API not ready on port ${down.join(", ")}; run scripts/pool.sh status`);
}

function releaseRunLock() {
  if (readLock(POOL_RUN_LOCK)?.pid === String(process.pid)) fs.rmSync(POOL_RUN_LOCK, { force: true });
}

export default async function poolSetup() {
  try {
    await assertWorkersReady();
  } catch (e) {
    releaseRunLock();
    throw e;
  }
  return releaseRunLock;
}
