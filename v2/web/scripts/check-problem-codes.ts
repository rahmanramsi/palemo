// Checks that every problem/field code documented in v2/api/openapi.yaml has a message in
// src/api/problem-codes.ts / problem-messages.ts / field-messages.ts (W4 foundation). Run: `bun run api:check-codes` after api:generate.
// A code is a backticked snake_case word after an HTTP status ("409 `task_closed`", or after a
// field name: "422 `mission` `not_allowed`"), after "code"
// ("code `out_of_range`"), or chained to one of those with ",", "/" or "or".
import { readFileSync } from "node:fs";

const spec = readFileSync(new URL("../../api/openapi.yaml", import.meta.url), "utf8");
// Code messages live in problem-codes.ts (lazy chunk); field codes in field-messages.ts.
const messages = ["problem-codes.ts", "problem-messages.ts", "field-messages.ts"]
  .map((f) => readFileSync(new URL(`../src/api/${f}`, import.meta.url), "utf8"))
  .join("\n");

const code = "`([a-z][a-z0-9_]*)`";
// "422 `mission` `not_allowed`": a backticked field name (also `missions[i].id`) right after the
// status and directly before another backticked word is the field, not the code.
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
// Not codes: enum values and field names that the pattern above can also catch.
const ignore = new Set([
  ...["user", "system", "task", "review", "pending", "decided", "field", "to"],
  // Server-to-server only (Ecopa webhook rejections, OIDC back-channel logout): never shown in the
  // browser, so they stay out of the main-chunk message map.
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
