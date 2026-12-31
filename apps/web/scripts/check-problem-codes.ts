import { readFileSync } from "node:fs";

const spec = readFileSync(new URL("../../api/openapi.yaml", import.meta.url), "utf8");
const messages = ["problem-codes.ts", "problem-messages.ts", "field-messages.ts"]
  .map((f) => readFileSync(new URL(`../src/api/${f}`, import.meta.url), "utf8"))
  .join("\n");

const code = "`([a-z][a-z0-9_]*)`";
const field = "`[a-z][a-z0-9_.\\[\\]]*`";
const chain = new RegExp(
  `(?:\\b[1-5]\\d\\d\\b(?:\\s+(?!field\\b)[A-Za-z]+)?(?:\\s+${field}(?=\\s+\`))?|\\bcodes?\\b(?:\\s+=)?)\\s+${code}((?:\\s*(?:,|/|\\bor\\b|\\band\\b)\\s*${code})*)`,
  "g",
);
const documented = new Set<string>();
for (const m of spec.matchAll(chain)) {
  documented.add(m[1]!);
  for (const more of (m[2] ?? "").matchAll(new RegExp(code, "g"))) documented.add(more[1]!);
}
const ignore = new Set([
  ...["user", "system", "task", "review", "pending", "decided", "field", "to"],
  ...["invalid_request", "invalid_signature", "registration_mismatch", "event_mismatch"],
  ...["app_slug_mismatch", "redirect_uri_mismatch", "invalid_payload"],
]);
const covered = new Set([...messages.matchAll(/^\s+([a-z][a-z0-9_]*):\s*msg/gm)].map((m) => m[1]));
const missing = [...documented].filter((c) => !covered.has(c) && !ignore.has(c)).sort();
if (missing.length > 0) {
  console.error(
    `Problem codes without a message in src/api/problem-codes.ts:\n  ${missing.join("\n  ")}`,
  );
  process.exit(1);
}
console.log(`OK: ${documented.size} documented codes covered.`);
