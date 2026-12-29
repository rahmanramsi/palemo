#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = process.env.JOURNEYS_OUT || path.join(os.homedir(), ".cache", "palemo-journeys");
const CATALOG_DIR = path.resolve(HERE, "../../docs/journeys");
const REC_DIR = path.join(OUT, "records");
const REVIEW = path.resolve(HERE, "../review.json");
const review = fs.existsSync(REVIEW) ? JSON.parse(fs.readFileSync(REVIEW, "utf8")) : { defects: [], rejected: [], notes: {} };
const pausedReason = new Map(JSON.parse(fs.readFileSync(path.resolve(HERE, "../groups.json"), "utf8")).paused.map((p) => [p.id, p.reason]));
const defectsOf = (id) => (review.defects ?? []).filter((d) => d.journeys?.includes(id));

function readCatalog() {
  const map = new Map();
  if (!fs.existsSync(CATALOG_DIR)) return map;
  const files = fs.readdirSync(CATALOG_DIR).filter((f) => f.endsWith(".md") && f !== "README.md");
  for (const file of files) {
  let section = "";
  let cur = null;
  let last = null;
  for (const line of fs.readFileSync(path.join(CATALOG_DIR, file), "utf8").split("\n")) {
    const h1 = line.match(/^# (.+)/);
    if (h1) {
      section = h1[1].trim();
      cur = null;
      continue;
    }
    const h3 = line.match(/^## (J-[A-Z]+\d+[a-z]?)\s*[—–-]\s*(.+)$/);
    if (h3) {
      cur = { id: h3[1], title: h3[2].trim(), section, goal: "", role: "", mobile: false };
      map.set(cur.id, cur);
      continue;
    }
    if (!cur) continue;
    const isWrappedContinuationOfPreviousField = last && /^\s{2,}\S/.test(line) && !/^\s*-\s/.test(line);
    if (isWrappedContinuationOfPreviousField) {
      cur[last] += " " + line.trim().replace(/`/g, "");
      continue;
    }
    last = null;
    const goal = line.match(/^\s*-\s*\*\*Tujuan:\*\*\s*(.+)$/);
    if (goal) { cur.goal = goal[1].trim(); last = "goal"; }
    const role = line.match(/^\s*-\s*\*\*Role:\*\*\s*(.+)$/);
    if (role) { cur.role = role[1].trim().replace(/`/g, ""); last = "role"; }
    const mob = line.match(/^\s*-\s*\*\*Ponsel[^*]*:\*\*\s*(\S+)/i);
    if (mob) cur.mobile = /^ya/i.test(mob[1]);
  }
  }
  return map;
}

const catalog = readCatalog();
const records = fs.existsSync(REC_DIR)
  ? fs
      .readdirSync(REC_DIR)
      .filter((f) => f.endsWith(".json"))
      .map((f) => JSON.parse(fs.readFileSync(path.join(REC_DIR, f), "utf8")))
  : [];

const GROUPS = ["Staff", "Supervisor", "Manager", "Admin"];
const groupOf = (rec, cat) => {
  const s = cat?.section ?? "";
  const bySection = GROUPS.find((g) => s.toLowerCase().startsWith(g.toLowerCase()));
  if (bySection) return bySection;
  const acc = rec?.account;
  if (acc) return acc[0].toUpperCase() + acc.slice(1);
  return "Lainnya";
};

const seen = new Set(records.map((r) => `${r.id}|${r.project}`));
const neverRunShownAsSkipped = [];
for (const c of catalog.values()) {
  for (const project of c.mobile ? ["desktop", "mobile"] : ["desktop"]) {
    if (seen.has(`${c.id}|${project}`)) continue;
    neverRunShownAsSkipped.push({ id: c.id, title: c.title, name: `${c.id} ${c.title} (${project})`, project, status: "skipped",
      message: pausedReason.has(c.id) ? `Dijeda: ${pausedReason.get(c.id)}` : "Belum dijalankan (tidak ada rekaman)", steps: [], screenshots: [], mp4: null, trace: null,
      account: null, role: c.role, failingStep: null, missing: true });
  }
}
const all = [...records, ...neverRunShownAsSkipped].sort((a, b) =>
  a.id === b.id ? a.project.localeCompare(b.project) : a.id.localeCompare(b.id, "en", { numeric: true }),
);

const results = all.map((r) => {
  const o = { name: r.name ?? `${r.id} ${r.title} (${r.project})`, status: r.status };
  if (r.message) {
    const at = r.failingStep ? ` [langkah ${r.failingStep.n} @ ${fmt(r.failingStep.atMs)}]` : "";
    o.message = r.message + at;
  }
  if (r.mp4) o.file = r.mp4;
  return o;
});
fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify(results, null, 2));

function fmt(ms) {
  if (ms == null) return "–";
  const s = Math.max(0, ms) / 1000;
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
}
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const rel = (p) => (p ? path.relative(OUT, p).split(path.sep).map(encodeURIComponent).join("/") : "");

const counts = {};
for (const r of all) {
  const g = groupOf(r, catalog.get(r.id));
  counts[g] ??= { passed: 0, failed: 0, skipped: 0 };
  counts[g][r.status] = (counts[g][r.status] ?? 0) + 1;
}

function reviewBlock(jid) {
  const n = review.notes?.[jid];
  const ds = defectsOf(jid);
  if (!n && !ds.length) return "";
  const links = ds.map((d) => `<a href="#${esc(d.id)}" class="sev ${esc(d.severity)}">${esc(d.id)}</a>`).join(" ");
  return `<p class="review"><b>Reviewer (brief-blind):</b> ${n ? `tujuan ${esc(n.goal)}${n.verdict ? ` · <i>${esc(n.verdict)}</i>` : ""} — ${esc(n.note)}` : ""}${links ? ` <span class="dlinks">${links}</span>` : ""}</p>`;
}
const SEV = { high: 0, medium: 1, low: 2 };
const STATUS = { fixed: "diperbaiki", remaining: "tersisa", partly: "sebagian", open: "terbuka" };
const defectsHtml = (review.defects ?? []).length
  ? `<h2 id="cacat">Cacat aplikasi (${review.defects.length})</h2>
<table class="defects"><tr><th>ID</th><th>Severity</th><th>Status ${esc(review.round ?? "")}</th><th>Journey</th><th>Cacat</th><th>Bukti</th></tr>
${[...review.defects].sort((a, b) => (SEV[a.severity] ?? 9) - (SEV[b.severity] ?? 9)).map((d) => `<tr id="${esc(d.id)}"><td>${esc(d.id)}</td><td><span class="sev ${esc(d.severity)}">${esc(d.severity)}</span></td><td>${d.status ? `<span class="st ${esc(d.status)}">${esc(STATUS[d.status] ?? d.status)}</span><br>${esc(d.status_note ?? "")}` : ""}</td><td>${esc(d.journeys.join(", "))}</td><td><b>${esc(d.title)}</b><br>${esc(d.desc)}</td><td>${(d.evidence ?? []).map((e) => [e.mp4 ? `<a href="${rel(path.join(OUT, e.mp4))}" target="_blank">${esc(path.basename(e.mp4))}</a> ${esc(e.t ?? "")}` : "", e.shot ? `<a href="${rel(path.join(OUT, e.shot))}" target="_blank">screenshot</a>` : ""].filter(Boolean).join(" · ")).join("<br>")}</td></tr>`).join("\n")}
</table>
${(review.new_findings ?? []).length ? `<h3>Temuan baru ronde ini</h3><ul>${review.new_findings.map((x) => `<li><b>${esc(x.id)}</b> (${esc(x.journeys.join(", "))}) — ${esc(x.desc)} ${(x.evidence ?? []).map((e) => `<a href="${rel(path.join(OUT, e.mp4))}" target="_blank">${esc(path.basename(e.mp4))}</a> ${esc(e.t ?? "")}${e.shot ? ` · <a href="${rel(path.join(OUT, e.shot))}" target="_blank">screenshot</a>` : ""}`).join("; ")}</li>`).join("")}</ul>` : ""}
${(review.rejected ?? []).length ? `<h3>Temuan reviewer yang ditolak / dikoreksi</h3><ul>${review.rejected.map((x) => `<li><b>${esc(x.journey)}</b> — ${esc(x.claim)}: ${esc(x.decision)}</li>`).join("")}</ul>` : ""}`
  : "";

let vid = 0;
function card(r) {
  const cat = catalog.get(r.id);
  const id = `v${vid++}`;
  const badge = { passed: "BERHASIL", failed: "GAGAL", skipped: "DILEWATI" }[r.status] ?? r.status;
  const steps = (r.steps ?? [])
    .map((s) => {
      const shot = s.screenshot ? ` <a href="${rel(s.screenshot)}" target="_blank">screenshot</a>` : "";
      const cls = s.status === "failed" ? ' class="bad"' : "";
      return `<li${cls}><button type="button" data-v="${id}" data-t="${(s.startMs ?? 0) / 1000}">${fmt(s.startMs)}</button> <b>${esc(s.n === "00" ? "masuk" : "langkah " + s.n)}</b> ${esc(s.text)}${shot}</li>`;
    })
    .join("");
  const fail =
    r.status === "failed"
      ? `<p class="reason"><b>Alasan:</b> ${r.failingStep ? `langkah ${esc(r.failingStep.n)} (${esc(r.failingStep.text)}) pada <button type="button" data-v="${id}" data-t="${r.failingStep.atMs / 1000}">${fmt(r.failingStep.atMs)}</button> — ` : ""}${esc(r.message)}</p>`
      : r.message
        ? `<p class="muted">${esc(r.message)}</p>`
        : "";
  const video = r.mp4
    ? `<video id="${id}" controls preload="metadata" src="${rel(r.mp4)}"></video><p class="links"><a href="${rel(r.mp4)}" target="_blank">▶ Putar / unduh MP4</a>${
        r.screenshots?.length ? ` · <a href="${rel(path.dirname(r.screenshots[0]))}/" target="_blank">semua screenshot (${r.screenshots.length})</a>` : ""
      }${r.trace ? ` · <a href="${rel(r.trace)}">trace</a>` : ""}</p>`
    : `<p class="muted">Tidak ada video.</p>`;
  return `<article class="card ${r.status}" data-status="${r.status}">
<header><span class="badge ${r.status}">${badge}</span> <h3>${esc(r.id)} — ${esc(r.title ?? cat?.title ?? "")}</h3> <span class="proj">${esc(r.project)}${r.width ? ` · ${r.width}px` : ""}</span></header>
<p class="role">${esc(r.role || cat?.role || "")}</p>
${cat?.goal ? `<p class="goal">${esc(cat.goal)}</p>` : ""}
${fail}
${reviewBlock(r.id)}
${video}
${steps ? `<ol class="steps">${steps}</ol>` : ""}
</article>`;
}

const byGroup = new Map();
for (const r of all) {
  const g = groupOf(r, catalog.get(r.id));
  if (!byGroup.has(g)) byGroup.set(g, []);
  byGroup.get(g).push(r);
}
const order = [...GROUPS, ...[...byGroup.keys()].filter((g) => !GROUPS.includes(g))].filter((g) => byGroup.has(g));
const total = { passed: 0, failed: 0, skipped: 0 };
for (const r of all) total[r.status] = (total[r.status] ?? 0) + 1;

const html = `<!doctype html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Palemo v2 — rekaman user journey</title>
<style>
:root{color-scheme:light dark;--ok:#11823b;--bad:#c4231b;--skip:#6b7280;--bg:#f6f7f5;--fg:#141414;--card:#fff;--line:#dfe3dc}
@media (prefers-color-scheme:dark){:root{--bg:#121412;--fg:#eceeea;--card:#1c1f1c;--line:#2e332e}}
*{box-sizing:border-box}body{margin:0;font:15px/1.45 -apple-system,"Segoe UI",Roboto,Arial,sans-serif;background:var(--bg);color:var(--fg)}
main{max-width:1240px;margin:0 auto;padding:24px}h1{margin:.2em 0}h2{margin:28px 0 10px;border-bottom:2px solid var(--line);padding-bottom:4px}
table.sum{border-collapse:collapse;margin:10px 0}table.sum td,table.sum th{border:1px solid var(--line);padding:4px 10px;text-align:right}table.sum th:first-child,table.sum td:first-child{text-align:left}
.filters button{margin-right:6px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(520px,1fr));gap:16px}
.card{background:var(--card);border:1px solid var(--line);border-left:6px solid var(--skip);border-radius:10px;padding:12px 14px}
.card.passed{border-left-color:var(--ok)}.card.failed{border-left-color:var(--bad)}
.card header{display:flex;flex-wrap:wrap;align-items:baseline;gap:8px}.card h3{margin:0;font-size:16px;flex:1}
.badge{color:#fff;border-radius:6px;padding:2px 8px;font-weight:700;font-size:12px;background:var(--skip)}.badge.passed{background:var(--ok)}.badge.failed{background:var(--bad)}
.proj,.muted,.role{color:#777;font-size:13px}.role{margin:4px 0 0}.goal{font-style:italic;margin:6px 0}
.reason{background:rgba(196,35,27,.1);border-radius:6px;padding:6px 8px}
video{width:100%;max-height:440px;background:#000;border-radius:6px;margin-top:6px}
.steps{padding-left:18px;margin:8px 0 0;font-size:14px}.steps li{margin:2px 0}.steps li.bad{color:var(--bad);font-weight:600}
.steps button,.reason button{font:inherit;font-variant-numeric:tabular-nums;cursor:pointer;border:1px solid var(--line);background:transparent;color:inherit;border-radius:4px;padding:0 4px}
.links{margin:4px 0;font-size:13px}a{color:#1a6bd6}
.review{background:rgba(26,107,214,.08);border-radius:6px;padding:6px 8px;font-size:14px;margin:6px 0}
table.defects{border-collapse:collapse;width:100%;font-size:14px}table.defects td,table.defects th{border:1px solid var(--line);padding:5px 8px;vertical-align:top;text-align:left}
.sev{border-radius:5px;padding:1px 6px;font-size:12px;font-weight:700;color:#fff;background:var(--skip);text-decoration:none}.sev.high{background:var(--bad)}.sev.medium{background:#b86e00}.st{border-radius:5px;padding:1px 6px;font-size:12px;font-weight:700;color:#fff;background:var(--skip)}.st.fixed{background:#1f8a3b}.st.remaining{background:var(--bad)}.st.partly{background:#b86e00}
</style></head><body><main>
<h1>Palemo v2 — rekaman user journey</h1>
<p class="muted">Dibuat ${esc(new Date().toLocaleString("id-ID"))} · ${all.length} rekaman: ${total.passed} berhasil, ${total.failed} gagal, ${total.skipped} dilewati. Klik waktu langkah untuk melompat di video.</p>
<table class="sum"><tr><th>Role</th><th>Berhasil</th><th>Gagal</th><th>Dilewati</th></tr>
${order.map((g) => `<tr><td><a href="#${esc(g)}">${esc(g)}</a></td><td>${counts[g].passed ?? 0}</td><td>${counts[g].failed ?? 0}</td><td>${counts[g].skipped ?? 0}</td></tr>`).join("\n")}
</table>
${defectsHtml}
<p class="filters"><button type="button" data-f="all">Semua</button><button type="button" data-f="failed">Hanya gagal</button><button type="button" data-f="passed">Hanya berhasil</button></p>
${order.map((g) => `<section id="${esc(g)}"><h2>${esc(g)}</h2><div class="grid">${byGroup.get(g).map(card).join("\n")}</div></section>`).join("\n")}
</main>
<script>
document.addEventListener("click", (e) => {
  const b = e.target.closest("button[data-v]");
  if (b) { const v = document.getElementById(b.dataset.v); if (v) { v.currentTime = Number(b.dataset.t); v.play(); } return; }
  const f = e.target.closest("button[data-f]");
  if (f) document.querySelectorAll(".card").forEach((c) => { c.hidden = f.dataset.f !== "all" && c.dataset.status !== f.dataset.f; });
});
</script></body></html>`;
fs.writeFileSync(path.join(OUT, "index.html"), html);
console.log(`report: ${records.length} records, ${neverRunShownAsSkipped.length} not run → ${path.join(OUT, "results.json")}, ${path.join(OUT, "index.html")}`);
