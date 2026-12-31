import { readFileSync } from "node:fs";
import { join } from "node:path";
import { root } from "./files";

type Step = Record<string, any>;
type Job = Record<string, any> & { steps?: Step[] };

const file = ".github/workflows/check.yml";
const gate = "required";
const targets: Record<string, string[]> = {
  static: ["make install", "make check-fast", "make check-web", "make check-supply"],
  "api-tests": ['make -C apps/api "$TARGET"'],
  image: ["make check-image"],
  gates: ["scripts/checks/gates-changed.sh"],
};
const matrix = ["test", "test-devlogin"];
const problems: string[] = [];
const workflow = Bun.YAML.parse(readFileSync(join(root, file), "utf8")) as any;
const jobs = workflow.jobs as Record<string, Job>;
const others = Object.keys(jobs).filter((name) => name !== gate);

for (const event of ["pull_request", "push"])
  if (!(event in (workflow.on ?? {}))) problems.push(`pemicu ${event} hilang`);
for (const event of ["pull_request", "push"])
  for (const key of ["paths", "paths-ignore", "branches-ignore"])
    if (workflow.on?.[event]?.[key]) problems.push(`${event}.${key} melewatkan pemeriksaan`);
if (workflow.on?.pull_request?.branches) problems.push("pull_request harus untuk semua cabang");
for (const branch of ["v2", "main"])
  if (!workflow.on?.push?.branches?.includes(branch)) problems.push(`push ke ${branch} hilang`);

for (const [name, job] of Object.entries(jobs)) {
  if (job["continue-on-error"] !== undefined) problems.push(`${name}: continue-on-error dilarang`);
  if (name !== gate && job["if"] !== undefined) problems.push(`${name}: if pada job dilarang`);
  for (const step of job.steps ?? [])
    if (step["continue-on-error"] !== undefined)
      problems.push(`${name}: continue-on-error dilarang`);
}
for (const [name, commands] of Object.entries(targets))
  for (const command of commands)
    if (!jobs[name]?.steps?.some((step) => step["run"] === command && step["if"] === undefined))
      problems.push(`${name}: langkah "${command}" harus ada, utuh, dan tanpa if`);
if (jobs["api-tests"]?.["strategy"]?.matrix?.target?.join() !== matrix.join())
  problems.push(`api-tests: matrix.target harus ${matrix.join(", ")}`);

const required = jobs[gate];
const step = required?.steps?.[0];
const wanted = others.map(() => "success").join(" ");
if (required?.["if"] !== "always()") problems.push(`${gate}: harus memakai if: always()`);
if ([...(required?.["needs"] ?? [])].sort().join() !== [...others].sort().join())
  problems.push(`${gate}: needs harus memuat semua job lain`);
if (
  required?.steps?.length !== 1 ||
  step?.["if"] !== undefined ||
  step?.["run"] !== `test "$RESULTS" = "${wanted}"` ||
  step?.["env"]?.RESULTS !== "${{ join(needs.*.result, ' ') }}"
)
  problems.push(`${gate}: harus memeriksa bahwa semua job berhasil`);

const owners = readFileSync(join(root, ".github/CODEOWNERS"), "utf8")
  .split("\n")
  .map((line) => line.trim().split(/\s+/))
  .filter((parts) => parts.length > 1 && parts.slice(1).every((owner) => owner.startsWith("@")))
  .map((parts) => parts[0]);
for (const path of [
  "/.github/",
  "/.gitleaks.toml",
  "/Dockerfile",
  "/Makefile",
  "/apps/api/Makefile",
  "/apps/api/cmd/migrationlint/",
  "/apps/api/db/",
  "/apps/api/deploy/",
  "/apps/api/internal/securitytest/",
  "/compose.production.yaml",
  "/scripts/",
])
  if (!owners.includes(path)) problems.push(`.github/CODEOWNERS: ${path} tidak punya pemilik`);

for (const problem of problems) console.error(`${file}: ${problem}`);
console.log(`${others.length + 1} job diperiksa`);
process.exit(problems.length > 0 ? 1 : 0);
