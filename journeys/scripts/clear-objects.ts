import { S3Client } from "bun";

const asPrefix = (value: string | undefined) => {
  const trimmed = (value ?? "").trim().replace(/\/+$/, "");
  return trimmed ? `${trimmed}/` : "";
};
const developmentPrefix = asPrefix(process.env.PALEMO_OBJECT_STORE_PREFIX);
const prefix = asPrefix(process.env.JOURNEYS_OBJECT_PREFIX ?? "journeys");
const listPageSize = 1000;

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

if (!/^journeys(\/[a-z0-9-]+){0,3}\/$/.test(prefix) || prefix === developmentPrefix || developmentPrefix.startsWith(prefix)) {
  throw new Error("JOURNEYS_OBJECT_PREFIX must be journeys or start with journeys/, and be separate from the development prefix");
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

async function keysOrNoBucket(): Promise<string[]> {
  try {
    return await keysUnder(prefix);
  } catch (error) {
    if ((error as { code?: string }).code === "NoSuchBucket") return [];
    throw error;
  }
}

const poolWorkerPrefix = /^w\d+\//;
const stale = (await keysOrNoBucket()).filter((key) => !poolWorkerPrefix.test(key.slice(prefix.length)));
for (const key of stale) await s3.delete(key);

console.log(`objects under ${prefix}: removed ${stale.length}`);
