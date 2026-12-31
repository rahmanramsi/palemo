import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

export const root = resolve(import.meta.dir, "../..");

const agentFolder = ".bb/";

function gitFiles(...args: string[]): string[] {
  const git = spawnSync("git", ["ls-files", "-z", ...args], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 1 << 28,
  });
  if (git.status !== 0) throw new Error(`git ls-files failed: ${git.stderr}`);
  return git.stdout.split("\0").filter(Boolean);
}

export function repoFiles(): string[] {
  const untracked = gitFiles("-o", "--exclude-standard").filter(
    (path) => !path.startsWith(agentFolder),
  );
  return [...new Set([...gitFiles("-c"), ...untracked])]
    .filter((path) => existsSync(join(root, path)))
    .sort();
}
