import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { gzipSync } from "node:zlib";

type Budget = {
  initial_js_kb: number;
  initial_css_kb: number;
  largest_lazy_js_kb: number;
  total_js_kb: number;
};

const web = resolve(import.meta.dir, "..");
const dist = join(web, "dist");
const budget = JSON.parse(readFileSync(join(web, "bundle-budget.json"), "utf8")) as Budget;

if (!existsSync(join(dist, "index.html"))) {
  console.error("dist/index.html is missing: run bun run build first");
  process.exit(1);
}

const html = readFileSync(join(dist, "index.html"), "utf8");
const assets = readdirSync(join(dist, "assets"));
const gzipKb = (name: string) =>
  gzipSync(readFileSync(join(dist, "assets", name)), { level: 9 }).length / 1000;

const referenced = [...html.matchAll(/(?:src|href)="\/assets\/([^"]+)"/g)].map(
  (match) => match[1]!,
);
const staticImport = /(?:\bfrom|\bimport)\s*["']\.\/([^"']+\.js)["']/g;

const initialJs = new Set<string>();
const pending = referenced.filter((name) => name.endsWith(".js"));
for (let name = pending.pop(); name; name = pending.pop()) {
  if (initialJs.has(name)) continue;
  initialJs.add(name);
  const code = readFileSync(join(dist, "assets", name), "utf8");
  for (const match of code.matchAll(staticImport)) pending.push(basename(match[1]!));
}
const initialCss = referenced.filter((name) => name.endsWith(".css"));
if (initialJs.size === 0 || initialCss.length === 0) {
  console.error("dist/index.html has no entry script or stylesheet");
  process.exit(1);
}

const sum = (names: Iterable<string>) =>
  [...names].reduce((total, name) => total + gzipKb(name), 0);
const js = assets.filter((name) => name.endsWith(".js"));
const lazy = js
  .filter((name) => !initialJs.has(name))
  .map((name) => ({ name, kb: gzipKb(name) }))
  .sort((a, b) => b.kb - a.kb);

const measured: [keyof Budget, number, string][] = [
  ["initial_js_kb", sum(initialJs), [...initialJs].join(", ")],
  ["initial_css_kb", sum(initialCss), initialCss.join(", ")],
  ["largest_lazy_js_kb", lazy[0]?.kb ?? 0, lazy[0]?.name ?? "-"],
  ["total_js_kb", sum(js), `${js.length} files`],
];

let failed = false;
for (const [name, size, source] of measured) {
  const over = size > budget[name];
  failed ||= over;
  console.log(
    `${over ? "OVER" : "ok"}  ${name}: ${size.toFixed(1)} of ${budget[name]} (gzip)  ${source}`,
  );
}
if (failed) {
  console.error(
    "bundle budget exceeded: load the feature lazily, or raise bundle-budget.json with a reason",
  );
  process.exit(1);
}
