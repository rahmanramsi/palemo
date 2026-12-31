import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";

const web = resolve(import.meta.dir, "..");
const contract = resolve(web, "../api/openapi.yaml");
const client = "src/api/generated";
const catalogs = ["src/locales/en/messages.po", "src/locales/id/messages.po"];
const compiled = ["src/locales/en/messages.ts", "src/locales/id/messages.ts"];
const inputs = ["src", "package.json", "tsconfig.json", "lingui.config.ts", "orval.config.ts"];

const work = mkdtempSync(join(tmpdir(), "palemo-generated-"));
const copy = join(work, "web");
const problems: string[] = [];

function run(...script: string[]) {
  const { status, stdout, stderr } = spawnSync(process.execPath, ["run", ...script], {
    cwd: copy,
    encoding: "utf8",
  });
  if (status !== 0) throw new Error(`${script.join(" ")} failed\n${stdout}\n${stderr}`);
}

function filesIn(base: string, path: string): string[] {
  return readdirSync(join(base, path), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(base, join(entry.parentPath, entry.name)));
}

function compare(path: string, command: string) {
  const [mine, fresh] = [web, copy].map((base) => {
    const file = join(base, path);
    return existsSync(file) ? readFileSync(file, "utf8") : undefined;
  });
  if (mine !== fresh) problems.push(`${path} is stale: run bun run ${command}`);
}

function untranslated(path: string): string[] {
  return readFileSync(join(copy, path), "utf8")
    .split(/\n\n+/)
    .filter((entry) => /\nmsgstr ""\s*$/.test(entry) && !/^msgid ""$/m.test(entry))
    .map((entry) => /^msgid (.*)$/m.exec(entry)?.[1] ?? entry);
}

try {
  mkdirSync(join(work, "api"), { recursive: true });
  mkdirSync(copy);
  cpSync(contract, join(work, "api/openapi.yaml"));
  for (const input of inputs) cpSync(join(web, input), join(copy, input), { recursive: true });
  symlinkSync(join(web, "node_modules"), join(copy, "node_modules"));

  run("api:generate");
  for (const path of new Set([...filesIn(web, client), ...filesIn(copy, client)]))
    compare(path, "api:generate");

  run("i18n:extract");
  for (const path of catalogs) compare(path, "i18n:extract");
  for (const text of untranslated("src/locales/id/messages.po"))
    problems.push(`src/locales/id/messages.po: no translation for ${text}`);

  run("i18n:compile");
  for (const path of compiled) compare(path, "i18n:compile");
} finally {
  rmSync(work, { recursive: true, force: true });
}

for (const problem of problems) console.error(problem);
if (problems.length > 0) process.exit(1);
console.log("generated client, catalogs and translations are up to date");
