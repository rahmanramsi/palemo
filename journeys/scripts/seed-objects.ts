import { S3Client } from "bun";
import { execFileSync } from "node:child_process";

const asPrefix = (value: string | undefined) => {
  const trimmed = (value ?? "").trim().replace(/\/+$/, "");
  return trimmed ? `${trimmed}/` : "";
};
const sourcePrefix = asPrefix(process.env.PALEMO_OBJECT_STORE_PREFIX);
const prefix = asPrefix(process.env.JOURNEYS_OBJECT_PREFIX ?? "journeys");
const database = process.env.JOURNEYS_DB ?? "palemo_v2_journeys";
const container = process.env.JOURNEYS_PG_CONTAINER ?? "palemo_v2_postgres";
const listPageSize = 1000;

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

if (!/^[a-z0-9-]+(\/[a-z0-9-]+){0,3}\/$/.test(prefix) || prefix === sourcePrefix || sourcePrefix.startsWith(prefix)) {
  throw new Error("JOURNEYS_OBJECT_PREFIX must be a non-empty key prefix separate from the development prefix");
}

const s3 = new S3Client({
  endpoint: required("PALEMO_OBJECT_STORE_ENDPOINT"),
  bucket: required("PALEMO_OBJECT_STORE_BUCKET"),
  region: process.env.PALEMO_OBJECT_STORE_REGION?.trim() || "us-east-1",
  accessKeyId: required("PALEMO_OBJECT_STORE_ACCESS_KEY"),
  secretAccessKey: required("PALEMO_OBJECT_STORE_SECRET_KEY"),
});

async function keysUnder(keyPrefix: string): Promise<string[]> {
  const keys: string[] = [];
  let startAfter: string | undefined;
  for (;;) {
    const page = await s3.list({ prefix: keyPrefix, maxKeys: listPageSize, ...(startAfter ? { startAfter } : {}) });
    const batch = (page.contents ?? []).map((o) => o.key);
    keys.push(...batch);
    if (!page.isTruncated || batch.length === 0) return keys;
    startAfter = batch[batch.length - 1];
  }
}

function referencedKeys(): string[] {
  const out = execFileSync(
    "docker",
    ["exec", container, "psql", "-U", "postgres", "-d", database, "-Atc", "SELECT object_key FROM knowledge_document_versions ORDER BY object_key"],
    { encoding: "utf8" },
  );
  return out.split("\n").map((k) => k.trim()).filter(Boolean);
}

const poolWorkerPrefix = /^w\d+\//;
const stale = (await keysUnder(prefix)).filter((key) => !poolWorkerPrefix.test(key.slice(prefix.length)));
for (const key of stale) await s3.delete(key);

let copied = 0;
let missing = 0;
for (const key of referencedKeys()) {
  const source = s3.file(`${sourcePrefix}${key}`);
  if (!(await source.exists())) {
    missing++;
    continue;
  }
  const stat = await source.stat();
  await s3.write(`${prefix}${key}`, await source.arrayBuffer(), { type: stat.type });
  copied++;
}

console.log(`objects under ${prefix}: removed ${stale.length}, copied ${copied}, missing in source ${missing}`);
