import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { repoFiles, root } from "./files";

type Check = {
  name: string;
  cwd: string;
  command: string[];
  skip?: () => string | undefined;
};
type Result = {
  check: Check;
  seconds: number;
  output: string;
  status: "ok" | "failed" | "skipped";
};

const budgetSeconds = 120;
const bun = process.execPath;
const tool = (name: string) => join(root, ".bin", name);

const make = (name: string, target = name): Check => ({
  name: `api:${name}`,
  cwd: "apps/api",
  command: ["make", "--no-print-directory", target],
});
const web = (name: string, script = name): Check => ({
  name: `web:${name}`,
  cwd: "apps/web",
  command: [bun, "run", script],
});
const journeys = (name: string, script: string): Check => ({
  name: `journeys:${name}`,
  cwd: "journeys",
  command: [bun, "run", script],
});

function migrationBase(): string | undefined {
  const wanted = process.env["MIGRATION_BASE"] || "origin/v2";
  const found = spawnSync("git", ["rev-parse", "--verify", "--quiet", `${wanted}^{commit}`], {
    cwd: root,
  });
  return found.status === 0 ? wanted : undefined;
}

const shellScripts = () => repoFiles().filter((path) => path.endsWith(".sh"));

const withoutCompose = () =>
  spawnSync("docker", ["compose", "version"]).status === 0
    ? undefined
    : "docker compose is not installed";

const fast: Check[] = [
  make("comments"),
  make("fmt", "fmt-check"),
  make("vet"),
  make("lint"),
  make("sqlc-vet"),
  make("sqlc-diff"),
  make("migrations-lint"),
  {
    name: "api:migrations-unchanged",
    cwd: "apps/api",
    command: ["make", "--no-print-directory", "migrations-unchanged", `BASE=${migrationBase()}`],
    skip: () => (migrationBase() ? undefined : "base branch not found; set MIGRATION_BASE"),
  },
  make("openapi-validate"),
  make("openapi-lint"),
  make("openapi-breaking"),
  make("openapi-diff"),
  make("handlers-fallback-diff"),
  make("test-unit"),
  make("test-static"),
  make("build", "build-check"),
  web("typecheck"),
  web("lint"),
  web("format", "format:check"),
  web("test"),
  web("problem-codes", "api:check-codes"),
  web("generated", "generated:check"),
  journeys("goto", "lint:goto"),
  journeys("typecheck", "typecheck"),
  journeys("comments", "lint:comments"),
  {
    name: "repo:comments",
    cwd: "apps/web",
    command: [bun, "scripts/check-comments.ts", join(root, "scripts")],
  },
  {
    name: "repo:format",
    cwd: "apps/web",
    command: [
      bun,
      "--bun",
      "node_modules/.bin/prettier",
      "--config",
      ".prettierrc.json",
      "--check",
      join(root, "scripts/checks/*.ts"),
    ],
  },
  { name: "repo:secrets", cwd: ".", command: [bun, "scripts/checks/secrets.ts", "files"] },
  {
    name: "repo:workflows",
    cwd: ".",
    command: [tool("actionlint"), "-shellcheck", tool("shellcheck")],
  },
  {
    name: "repo:workflow-security",
    cwd: ".",
    command: [tool("zizmor"), "--offline", "--no-progress", ".github/workflows"],
  },
  {
    name: "repo:shell",
    cwd: ".",
    command: [tool("shellcheck"), "--severity=warning", ...shellScripts()],
  },
  {
    name: "repo:compose",
    cwd: ".",
    command: [
      "docker",
      "compose",
      "-f",
      "compose.production.yaml",
      "--env-file",
      "production.env.example",
      "config",
      "--quiet",
    ],
    skip: withoutCompose,
  },
  {
    name: "repo:hardening",
    cwd: ".",
    command: [bun, "scripts/checks/hardening.ts", "compose"],
    skip: withoutCompose,
  },
  {
    name: "repo:dockerfile",
    cwd: ".",
    command: [bun, "scripts/checks/hardening.ts", "dockerfile"],
  },
  { name: "repo:workflow-shape", cwd: ".", command: [bun, "scripts/checks/workflow.ts"] },
  { name: "repo:exceptions", cwd: ".", command: [bun, "scripts/checks/findings.ts", "expiry"] },
];

function run(check: Check): Promise<Result> {
  const reason = check.skip?.();
  if (reason) return Promise.resolve({ check, seconds: 0, output: reason, status: "skipped" });
  const started = performance.now();
  return new Promise((done) => {
    const child = spawn(check.command[0]!, check.command.slice(1), {
      cwd: join(root, check.cwd),
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    const finish = (status: Result["status"]) =>
      done({ check, seconds: (performance.now() - started) / 1000, output, status });
    child.on("error", (error) => {
      output += String(error);
      finish("failed");
    });
    child.on("close", (code) => finish(code === 0 ? "ok" : "failed"));
  });
}

const slowestFirst = [
  "web:lint",
  "api:lint",
  "api:vet",
  "api:test-unit",
  "api:test-static",
  "web:format",
];
const rank = (check: Check) => {
  const at = slowestFirst.indexOf(check.name);
  return at < 0 ? slowestFirst.length : at;
};

const wanted = process.argv.slice(2);
const unknown = wanted.filter((name) => !fast.some((check) => check.name === name));
if (unknown.length > 0) {
  console.error(
    `unknown check: ${unknown.join(", ")}\navailable: ${fast.map((c) => c.name).join(" ")}`,
  );
  process.exit(2);
}
if (!existsSync(tool("actionlint"))) {
  console.error("pinned tools are missing: run make install");
  process.exit(2);
}

const queue = fast
  .filter((check) => wanted.length === 0 || wanted.includes(check.name))
  .sort((a, b) => rank(a) - rank(b));
const jobs = Math.max(1, Number(process.env["CHECK_JOBS"] ?? 4) || 4);
const results: Result[] = [];
const started = performance.now();

await Promise.all(
  Array.from({ length: jobs }, async () => {
    for (let check = queue.shift(); check; check = queue.shift()) {
      const result = await run(check);
      results.push(result);
      const label = { ok: "LOLOS", failed: "GAGAL", skipped: "DILEWATI" }[result.status];
      const note = result.status === "skipped" ? `  ${result.output}` : "";
      console.log(
        `${label.padEnd(8)} ${result.seconds.toFixed(1).padStart(6)}s  ${check.name}${note}`,
      );
    }
  }),
);

const failed = results.filter((result) => result.status === "failed");
const skipped = results.filter((result) => result.status === "skipped");
for (const { check, output } of failed) {
  console.log(
    `\n=== ${check.name} (${check.cwd}: ${check.command.slice(0, 4).join(" ")})\n${output.trimEnd()}`,
  );
}

const total = (performance.now() - started) / 1000;
console.log(
  `\n${results.length - failed.length - skipped.length} lolos, ${failed.length} gagal, ${skipped.length} dilewati, ${total.toFixed(1)}s`,
);
if (total > budgetSeconds) console.log(`PERINGATAN: melewati anggaran ${budgetSeconds}s`);
if (skipped.length > 0 && process.env["CI"] === "true") {
  console.log("GAGAL: di CI tidak ada pemeriksaan yang boleh dilewati");
  process.exit(1);
}
process.exit(failed.length > 0 ? 1 : 0);
