import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { root } from "./files";

type Exception = {
  tool: "osv" | "trivy" | "licence";
  scope: string;
  id: string;
  packages: string[];
  unusedFix?: string;
  reason: string;
  expires: string;
};
type Finding = { ids: string[]; package: string; version: string; fix: string; note: string };

const maxDays = 90;
const usage = "usage: findings.ts expiry | findings.ts osv|trivy SCOPE REPORT.json";
const [mode, scope, report] = process.argv.slice(2);
const file = process.env["EXCEPTIONS_FILE"] ?? join(root, "scripts/checks/exceptions.json");
const exceptions = JSON.parse(readFileSync(file, "utf8")) as Exception[];
const problems: string[] = [];

const day = 86_400_000;
const today = Date.parse(new Date().toISOString().slice(0, 10));
const seen = new Set<string>();
for (const entry of exceptions) {
  const name = `${entry.tool} ${entry.scope} ${entry.id}`;
  const expires = /^\d{4}-\d{2}-\d{2}$/.test(entry.expires ?? "") ? Date.parse(entry.expires) : NaN;
  if (seen.has(name)) problems.push(`${name}: pengecualian ganda`);
  seen.add(name);
  if (!(entry.packages?.length > 0) || entry.packages.some((item) => !item.trim()))
    problems.push(`${name}: packages kosong`);
  if ((entry.reason ?? "").trim().length < 20) problems.push(`${name}: alasan terlalu pendek`);
  if (Number.isNaN(expires)) problems.push(`${name}: expires bukan tanggal YYYY-MM-DD`);
  else if (expires < today) problems.push(`${name}: pengecualian kedaluwarsa ${entry.expires}`);
  else if (expires > today + maxDays * day)
    problems.push(`${name}: expires lebih dari ${maxDays} hari lagi`);
}

function osvFindings(data: any): Finding[] {
  return (data.results ?? []).flatMap((result: any) =>
    (result.packages ?? []).flatMap((entry: any) =>
      (entry.groups ?? []).map((group: any) => ({
        ids: [...new Set([...(group.ids ?? []), ...(group.aliases ?? [])])],
        package: entry.package.name,
        version: entry.package.version,
        fix: "",
        note: `severity ${group.max_severity || "?"}`,
      })),
    ),
  );
}

function trivyFindings(data: any): Finding[] {
  return (data.Results ?? []).flatMap((result: any) =>
    (result.Vulnerabilities ?? []).map((entry: any) => ({
      ids: [entry.VulnerabilityID],
      package: entry.PkgName,
      version: entry.InstalledVersion,
      fix: entry.FixedVersion ?? "",
      note: `${entry.Severity}, perbaikan: ${entry.FixedVersion || "belum ada"}`,
    })),
  );
}

if (mode === "osv" || mode === "trivy") {
  if (!scope || !report) throw new Error(usage);
  const data = JSON.parse(readFileSync(resolve(report), "utf8"));
  if (mode === "osv" && !(data.results?.length > 0))
    throw new Error(`${report}: bukan laporan osv-scanner`);
  if (mode === "trivy" && !(data.Results?.length > 0))
    throw new Error(`${report}: bukan laporan trivy`);
  const findings = mode === "osv" ? osvFindings(data) : trivyFindings(data);
  const allowed = exceptions.filter((entry) => entry.tool === mode && entry.scope === scope);
  const used = new Set<Exception>();
  const matched = new Set<string>();
  for (const finding of findings) {
    const text = `${scope}: ${finding.ids.join("/")} ${finding.package} ${finding.version} (${finding.note})`;
    const match = allowed.find(
      (entry) => finding.ids.includes(entry.id) && entry.packages.includes(finding.package),
    );
    if (!match) {
      problems.push(text);
      continue;
    }
    used.add(match);
    matched.add(`${match.id} ${finding.package}`);
    if (finding.fix !== (match.unusedFix ?? ""))
      problems.push(`${text}: perbaikan tidak sama dengan unusedFix di pengecualian`);
  }
  for (const entry of allowed)
    for (const item of entry.packages)
      if (!matched.has(`${entry.id} ${item}`))
        problems.push(`${scope}: ${entry.id} ${item} tidak lagi ditemukan; hapus pengecualiannya`);
  console.log(`${scope}: ${findings.length} temuan, ${used.size} pengecualian dipakai`);
} else if (mode === "expiry") {
  console.log(`${exceptions.length} pengecualian diperiksa`);
} else {
  throw new Error(usage);
}

for (const problem of [...new Set(problems)]) console.error(problem);
process.exit(problems.length > 0 ? 1 : 0);
