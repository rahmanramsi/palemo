import { readFileSync } from "node:fs";

type Exception = { tool: string; scope: string; id: string };
type Package = { name: string; version: string; ecosystem: string };

const allowed = new Set([
  "0BSD",
  "Apache-2.0",
  "BlueOak-1.0.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "CC-BY-4.0",
  "CC0-1.0",
  "ISC",
  "MIT",
  "MIT-0",
  "MPL-2.0",
  "OFL-1.1",
  "Python-2.0",
  "Unlicense",
  "Zlib",
]);
const systems: Record<string, string> = { Go: "go", npm: "npm" };
const service = process.env["LICENCE_SERVICE"] ?? "https://api.deps.dev";
const parallel = 24;

const [scope, report] = process.argv.slice(2);
if (!scope || !report) throw new Error("usage: licences.ts SCOPE REPORT.json");

const data = JSON.parse(readFileSync(report, "utf8"));
const packages: Package[] = (data.results ?? [])
  .flatMap((result: any) => (result.packages ?? []).map((entry: any) => entry.package))
  .filter((entry: Package) => entry.name !== "stdlib");
if (packages.length === 0)
  throw new Error(`${report}: no packages; run osv-scanner with --all-packages`);

function acceptable(expression: string): boolean {
  const text = expression.replace(/[()]/g, " ").trim();
  return text
    .split(/\s+OR\s+/)
    .some((choice) => choice.split(/\s+AND\s+/).every((name) => allowed.has(name.trim())));
}

async function licencesOf(entry: Package): Promise<string[]> {
  const system = systems[entry.ecosystem];
  if (!system) throw new Error(`${entry.name}: unknown ecosystem ${entry.ecosystem}`);
  const version =
    system === "go" && !entry.version.startsWith("v") ? `v${entry.version}` : entry.version;
  const url = `${service}/v3/systems/${system}/packages/${encodeURIComponent(entry.name)}/versions/${encodeURIComponent(version)}`;
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
      if (response.status === 404) return [];
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return ((await response.json()) as { licenses?: string[] }).licenses ?? [];
    } catch (error) {
      if (attempt === 4) throw new Error(`${entry.name}@${entry.version}: ${error}`);
      await Bun.sleep(attempt * 500);
    }
  }
}

const exceptions = JSON.parse(
  readFileSync(new URL("./exceptions.json", import.meta.url), "utf8"),
) as Exception[];
const excused = exceptions.filter((entry) => entry.tool === "licence" && entry.scope === scope);
const used = new Set<Exception>();
const problems: string[] = [];
const queue = [...packages];
await Promise.all(
  Array.from({ length: parallel }, async () => {
    for (let entry = queue.pop(); entry; entry = queue.pop()) {
      const licences = await licencesOf(entry);
      if (licences.length > 0 && licences.every(acceptable)) continue;
      const exception = excused.find((candidate) => candidate.id === entry.name);
      if (exception) used.add(exception);
      else
        problems.push(
          `${scope}: lisensi ${licences.join(", ") || "tidak diketahui"} di luar daftar: ${entry.name} ${entry.version}`,
        );
    }
  }),
);
for (const entry of excused)
  if (!used.has(entry))
    problems.push(`${scope}: ${entry.id} tidak lagi perlu dikecualikan; hapus entrinya`);
for (const problem of problems.sort()) console.error(problem);
console.log(`${scope}: lisensi ${packages.length} paket diperiksa`);
process.exit(problems.length > 0 ? 1 : 0);
