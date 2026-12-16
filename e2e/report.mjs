// Builds the HTML report (index + one page per screen) from crawl JSON, curated findings and assertion results.
// Usage: node e2e/report.mjs <crawlDir> <reportDir> <findings.json> [checks.json]
import fs from "node:fs";
import path from "node:path";

const [, , IN, OUT, FINDINGS, CHECKS] = process.argv;
fs.mkdirSync(path.join(OUT, "shots"), { recursive: true });
for (const f of fs.readdirSync(path.join(IN, "shots"))) fs.copyFileSync(path.join(IN, "shots", f), path.join(OUT, "shots", f));
const findings = FINDINGS && fs.existsSync(FINDINGS) ? JSON.parse(fs.readFileSync(FINDINGS, "utf8")) : { bugs: [], notes: [] };
const checks = CHECKS && fs.existsSync(CHECKS) ? JSON.parse(fs.readFileSync(CHECKS, "utf8")).results : [];
const pages = JSON.parse(fs.readFileSync(path.join(IN, "summary.json"), "utf8")).map((s) => JSON.parse(fs.readFileSync(path.join(IN, `${s.id}.json`), "utf8")));
const esc = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const OUTCOMES = {
  navigated: ["ok", "Navigated"], opened: ["ok", "Opened UI"], changed: ["ok", "Changed UI"], disabled: ["mute", "Disabled"],
  "no-effect": ["warn", "No visible effect"], "not-clickable": ["warn", "Not clickable"], missing: ["mute", "Not on fresh load"],
  "mock-gap": ["mute", "Mock data gap"], "backend-error": ["err", "Backend error"], crash: ["err", "Crash"],
};
const SEV = { critical: "err", high: "err", medium: "warn", low: "info", ux: "info" };
const STATUS = { fixed: ["ok", "Fixed"], open: ["warn", "Open"], backend: ["info", "Needs backend"], wontfix: ["mute", "By design"] };
const CSS = `
:root{--bg:#0b1020;--card:#121a2e;--line:#1f2a44;--ink:#e6ebf5;--ink2:#93a0bb;--ok:#3ecf8e;--warn:#f5b84b;--err:#ff6b6b;--info:#6aa8ff;--mute:#6b7690}
*{box-sizing:border-box}body{margin:0;font:14px/1.5 -apple-system,BlinkMacSystemFont,"SF Pro Text",Inter,sans-serif;background:var(--bg);color:var(--ink)}
.wrap{max-width:1280px;margin:0 auto;padding:32px 28px 80px}a{color:var(--info);text-decoration:none}a:hover{text-decoration:underline}
h1{font-size:26px;margin:0 0 4px}h2{font-size:18px;margin:32px 0 12px}h3{font-size:15px;margin:20px 0 8px}.sub{color:var(--ink2);margin:0 0 20px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:12px}.kpi{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px 16px}
.kpi b{display:block;font-size:24px}.kpi span{color:var(--ink2);font-size:12px}
table{width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--line);border-radius:12px;overflow:hidden;font-size:12.5px}
th,td{padding:8px 10px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}th{color:var(--ink2);font-weight:600;font-size:11px;text-transform:uppercase;letter-spacing:.04em;background:#0f1628}
tr:last-child td{border-bottom:0}.b{display:inline-block;padding:1px 8px;border-radius:999px;font-size:11px;font-weight:600;white-space:nowrap}
.b.ok{background:#3ecf8e22;color:var(--ok)}.b.warn{background:#f5b84b22;color:var(--warn)}.b.err{background:#ff6b6b22;color:var(--err)}.b.info{background:#6aa8ff22;color:var(--info)}.b.mute{background:#6b769022;color:var(--mute)}
code,.mono{font:11.5px ui-monospace,SFMono-Regular,Menlo,monospace;color:#c8d3ea}.muted{color:var(--ink2)}
.thumb{max-width:220px;max-height:60px;border-radius:6px;border:1px solid var(--line);background:#000}.shot{max-width:100%;border-radius:12px;border:1px solid var(--line)}
.bug{background:var(--card);border:1px solid var(--line);border-left:3px solid var(--warn);border-radius:10px;padding:12px 16px;margin:0 0 10px}
.bug.err{border-left-color:var(--err)}.bug.info{border-left-color:var(--info)}.bug.ok{border-left-color:var(--ok)}.bug h4{margin:0 0 4px;font-size:14px}.bug p{margin:4px 0;color:var(--ink2)}
.bug .meta{font-size:12px;color:var(--ink2)}nav.top{display:flex;gap:14px;flex-wrap:wrap;margin:0 0 18px;font-size:13px}
.bar{height:8px;border-radius:99px;background:var(--line);overflow:hidden;display:flex}.bar i{display:block;height:100%}details summary{cursor:pointer;color:var(--ink2)}`;
const shell = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${CSS}</style></head><body><div class="wrap">${body}</div></body></html>`;
const badge = (o) => { const [t, l] = OUTCOMES[o] ?? ["mute", o]; return `<span class="b ${t}">${esc(l)}</span>`; };
const statusBadge = (s) => { const [t, l] = STATUS[s] ?? ["mute", s ?? ""]; return s ? `<span class="b ${t}">${esc(l)}</span>` : ""; };
const bugCard = (b) => `<div class="bug ${b.status === "fixed" ? "ok" : SEV[b.severity] ?? "warn"}" id="${esc(b.id)}"><h4><span class="b ${SEV[b.severity] ?? "warn"}">${esc(b.severity)}</span> ${statusBadge(b.status)} ${esc(b.id)} · ${esc(b.title)}</h4>
  <div class="meta">Page: ${esc(b.page)}${b.where ? ` · <code>${esc(b.where)}</code>` : ""}</div>
  <p>${esc(b.detail)}</p>${b.fix ? `<p><b>${b.status === "fixed" ? "Fix" : "Suggested fix"}:</b> ${esc(b.fix)}</p>` : ""}${b.check ? `<p><b>Verified by:</b> <code>${esc(b.check)}</code></p>` : ""}${b.shot ? `<p><img class="thumb" style="max-height:160px;max-width:420px" src="shots/${esc(b.shot)}" alt=""></p>` : ""}</div>`;

const totals = {};
for (const p of pages) {
  const counts = {};
  p.results.forEach((r) => { counts[r.outcome] = (counts[r.outcome] ?? 0) + 1; totals[r.outcome] = (totals[r.outcome] ?? 0) + 1; });
  p.counts = counts;
  const bugs = findings.bugs.filter((b) => b.pageId === p.variant.id);
  const rows = p.results.map((r, i) => `<tr><td class="muted">${i + 1}</td><td>${r.shot ? `<img class="thumb" src="shots/${esc(r.shot)}" alt="" loading="lazy">` : ""}</td>
    <td><b>${esc(r.label || "(no accessible name)")}</b>${r.option !== undefined ? `<br><span class="muted">option:</span> ${esc(r.option)}` : ""}<br><code>${esc(r.tag)}</code>${r.shell ? ' <span class="b mute">sidebar</span>' : ""}</td>
    <td>${badge(r.outcome)}${r.nav ? `<br><span class="muted">${esc(r.nav)}</span>` : ""}${r.ctxChange ? `<br><span class="muted">view: ${esc(r.ctxChange)}</span>` : ""}${r.toast ? `<br><span class="muted">toast: ${esc(r.toast)}</span>` : ""}${r.note ? `<br><span class="muted">${esc(r.note)}</span>` : ""}</td>
    <td class="mono">${(r.calls ?? []).map((c) => `${esc(c.cmd)}${c.error ? ` <span style="color:var(--err)">✕ ${esc(c.error)}</span>` : ""}`).join("<br>")}</td>
    <td class="mono" style="color:var(--err)">${(r.errors ?? []).map(esc).join("<br>")}${r.afterShot ? `<br><a href="shots/${esc(r.afterShot)}">after screenshot</a>` : ""}</td></tr>`).join("");
  const body = `<nav class="top"><a href="index.html">← All screens</a></nav><h1>${esc(p.variant.title)}</h1>
  <p class="sub">URL <code>${esc(p.variant.url)}</code> · ${p.results.length} interactions · ${Math.round(p.ms / 1000)} s · each control exercised on a fresh page load</p>
  <div class="grid">${Object.entries(counts).map(([k, v]) => `<div class="kpi"><b>${v}</b><span>${badge(k)}</span></div>`).join("")}</div>
  ${bugs.length ? `<h2>Findings on this screen (${bugs.length})</h2>${bugs.map(bugCard).join("")}` : ""}
  <h2>Screen on load</h2><img class="shot" src="shots/${esc(p.variant.id)}-page.png" alt="">
  ${p.loadErrors.length || p.loadCalls.some((c) => c.error) ? `<h3>Errors while loading</h3><p class="mono" style="color:var(--err)">${[...p.loadErrors, ...p.loadCalls.filter((c) => c.error).map((c) => `${c.cmd}: ${c.error}`)].map(esc).join("<br>")}</p>` : ""}
  <details><summary>Backend calls on load (${p.loadCalls.length})</summary><p class="mono">${p.loadCalls.map((c) => esc(c.cmd)).join(", ")}</p></details>
  <h2>Every control</h2><table><thead><tr><th>#</th><th>Control</th><th>Label / type</th><th>Result</th><th>Backend calls</th><th>Errors</th></tr></thead><tbody>${rows}</tbody></table>`;
  fs.writeFileSync(path.join(OUT, `${p.variant.id}.html`), shell(`E2E · ${p.variant.title}`, body));
}

const allN = pages.reduce((s, p) => s + p.results.length, 0);
const crashes = (totals.crash ?? 0) + (totals["backend-error"] ?? 0);
const passed = checks.filter((c) => c.ok).length;
const order = ["critical", "high", "medium", "low", "ux"];
const bugs = [...findings.bugs].sort((a, b) => (a.status === "fixed") - (b.status === "fixed") || order.indexOf(a.severity) - order.indexOf(b.severity));
const colors = { ok: "#3ecf8e", warn: "#f5b84b", err: "#ff6b6b", mute: "#6b7690", info: "#6aa8ff" };
const index = `<h1>${esc(findings.meta?.title ?? "FilePorter — E2E test run")}</h1>
<p class="sub">${esc(findings.meta?.date ?? "")} · ${pages.length} screens · ${allN} interactions · ${checks.length} assertion checks</p>
<div class="grid">
  <div class="kpi"><b style="color:${passed === checks.length ? "var(--ok)" : "var(--err)"}">${passed}/${checks.length}</b><span>assertion checks passed</span></div>
  <div class="kpi"><b>${allN}</b><span>crawl interactions</span></div>
  <div class="kpi"><b style="color:${crashes ? "var(--err)" : "var(--ok)"}">${crashes}</b><span>crashes / backend errors</span></div>
  <div class="kpi"><b>${findings.bugs.filter((b) => b.status === "fixed").length}</b><span>${statusBadge("fixed")}</span></div>
  <div class="kpi"><b>${findings.bugs.filter((b) => b.status === "backend").length}</b><span>${statusBadge("backend")}</span></div>
  <div class="kpi"><b>${findings.bugs.filter((b) => !b.status || b.status === "open").length}</b><span>${statusBadge("open")}</span></div>
</div>
${(findings.summary ?? []).map((m) => `<p class="muted">${esc(m)}</p>`).join("")}
${checks.length ? `<h2>Assertion checks</h2><table><thead><tr><th>ID</th><th>Check</th><th>Result</th><th>Detail</th></tr></thead><tbody>
${checks.map((c) => `<tr><td><b>${esc(c.id)}</b></td><td>${esc(c.title)}</td><td>${c.ok ? '<span class="b ok">Pass</span>' : '<span class="b err">Fail</span>'}</td><td class="muted">${esc(c.detail)}</td></tr>`).join("")}</tbody></table>` : ""}
<h2>Bugs &amp; findings (${bugs.length})</h2>${bugs.map(bugCard).join("")}
<h2>Screens (full crawl)</h2>
<table><thead><tr><th>Screen</th><th>Interactions</th><th>Outcome mix</th></tr></thead><tbody>
${pages.map((p) => { const n = p.results.length || 1; return `<tr><td><a href="${esc(p.variant.id)}.html"><b>${esc(p.variant.title)}</b></a></td><td>${p.results.length}</td>
<td style="min-width:300px"><div class="bar">${Object.entries(p.counts).map(([k, v]) => `<i title="${esc(OUTCOMES[k]?.[1] ?? k)}: ${v}" style="width:${(v / n) * 100}%;background:${colors[OUTCOMES[k]?.[0] ?? "mute"]}"></i>`).join("")}</div>
<span class="muted" style="font-size:11.5px">${Object.entries(p.counts).map(([k, v]) => `${OUTCOMES[k]?.[1] ?? k} ${v}`).join(" · ")}</span></td></tr>`; }).join("")}
</tbody></table>
<h2>How this run worked</h2>${(findings.method ?? []).map((m) => `<p class="muted">${esc(m)}</p>`).join("")}
${(findings.notes ?? []).length ? `<h2>Notes &amp; limits</h2>${findings.notes.map((n) => `<p class="muted">• ${esc(n)}</p>`).join("")}` : ""}`;
fs.writeFileSync(path.join(OUT, "index.html"), shell(findings.meta?.title ?? "FilePorter E2E", index));
console.log("report:", path.join(OUT, "index.html"));
