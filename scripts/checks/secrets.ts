import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { repoFiles, root } from "./files";

const mode = process.argv[2];
const shared = [
  "--config",
  join(root, ".gitleaks.toml"),
  "--no-banner",
  "--redact=100",
  "--verbose",
  "--log-level=warn",
  "--ignore-gitleaks-allow",
];
const ignoreFiles = repoFiles().filter((path) => basename(path) === ".gitleaksignore");
if (ignoreFiles.length > 0) {
  console.error(`${ignoreFiles.join(", ")}: .gitleaksignore tidak diizinkan; pakai .gitleaks.toml`);
  process.exit(1);
}
const gitleaks = (args: string[], cwd: string) =>
  spawnSync(join(root, ".bin/gitleaks"), args, { cwd, stdio: "inherit" }).status ?? 2;

if (mode === "history") {
  process.exit(gitleaks(["git", ...shared, "."], root));
}
if (mode !== "files") {
  console.error("usage: secrets.ts files|history");
  process.exit(2);
}

const copy = mkdtempSync(join(tmpdir(), "palemo-secrets-"));
let status = 2;
try {
  for (const path of repoFiles()) {
    mkdirSync(join(copy, dirname(path)), { recursive: true });
    cpSync(join(root, path), join(copy, path));
  }
  status = gitleaks(["dir", ...shared, "."], copy);
} finally {
  rmSync(copy, { recursive: true, force: true });
}
process.exit(status);
