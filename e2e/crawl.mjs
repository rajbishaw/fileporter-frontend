// Deep crawl: every control on every screen, each exercised on its own fresh page load.
// Usage: npm run dev, then `node e2e/crawl.mjs <outDir>`; build HTML with `node e2e/report.mjs <outDir> <reportDir> <findings.json>`.
import fs from "node:fs";
import path from "node:path";
import { chooseEntireComputer, launch, openPage } from "./lib.mjs";

const OUT = process.argv[2] ?? "reports/.e2e-raw";
fs.mkdirSync(path.join(OUT, "shots"), { recursive: true });

const inScope = (p) => chooseEntireComputer(p);
const tab = (name) => async (p) => { await p.getByRole("tab", { name }).first().click().catch(() => {}); await p.waitForTimeout(600); };
export const VARIANTS = [
  { id: "overview", title: "Overview", url: "/?page=overview" },
  { id: "cleanup-start", title: "Clean up — start screen", url: "/?page=scan" },
  { id: "cleanup-scan", title: "Clean up — Scan (entire computer)", url: "/?page=scan", setup: inScope },
  { id: "cleanup-organise", title: "Clean up — To organise view", url: "/?page=scan&show=organise", setup: inScope },
  { id: "cleanup-duplicates", title: "Clean up — Duplicates view", url: "/?page=scan&show=duplicates", setup: inScope },
  { id: "cleanup-large", title: "Clean up — Large files view", url: "/?page=scan&show=large", setup: inScope },
  { id: "rules", title: "Folder Rules", url: "/?page=rules" },
  { id: "history", title: "History & Undo", url: "/?page=history" },
  { id: "devices", title: "Nearby Devices", url: "/?page=devices" },
  { id: "transfers-send", title: "Transfers — Send", url: "/?page=send" },
  { id: "transfers-incoming", title: "Transfers — Incoming", url: "/?page=transfers", setup: tab(/Incoming/) },
  { id: "transfers-outgoing", title: "Transfers — Outgoing", url: "/?page=transfers", setup: tab(/Outgoing/) },
  { id: "transfers-history", title: "Transfers — History", url: "/?page=transfers", setup: tab(/History/) },
  { id: "storage", title: "Storage Analytics (next release)", url: "/?page=storage" },
  { id: "ai", title: "AI Suggestions (locked)", url: "/?page=ai" },
  { id: "search", title: "Document Search (locked)", url: "/?page=search" },
  { id: "qr", title: "QR Pairing (locked)", url: "/?page=qr" },
  { id: "settings", title: "Settings", url: "/?page=settings" },
];
const only = process.env.ONLY ? process.env.ONLY.split(",") : null;

const SELECTOR = 'button, a[href], select, [role="tab"], [role="button"], [role="menuitem"], [role="switch"], input[type="checkbox"], input[type="radio"], summary, input[type="text"], input[type="search"], input[type="number"], input[type="date"], textarea';
function describe(el) {
  const label = (el.getAttribute("aria-label") || el.innerText || el.getAttribute("title") || el.getAttribute("placeholder") || el.value || "").replace(/\s+/g, " ").trim().slice(0, 80);
  const tag = el.tagName.toLowerCase() + (el.type && el.tagName === "INPUT" ? `[${el.type}]` : "") + (el.getAttribute("role") ? `[role=${el.getAttribute("role")}]` : "");
  return { label, tag };
}
const visible = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width && r.height && s.visibility !== "hidden" && s.display !== "none" && !el.closest("[hidden]"); };

const ENUM = ([sel, describeSrc, visibleSrc]) => {
  const describe = eval(`(${describeSrc})`), visible = eval(`(${visibleSrc})`);
  const seen = new Map(); const out = [];
  for (const el of document.querySelectorAll(sel)) {
    if (!visible(el)) continue;
    const { label, tag } = describe(el);
    const key = `${tag}|${label}`; const n = (seen.get(key) ?? 0) + 1; seen.set(key, n);
    out.push({ tag, label, occurrence: n, shell: !!el.closest("aside, .side, .sidebar"), disabled: !!el.disabled || el.getAttribute("aria-disabled") === "true",
      options: el.tagName === "SELECT" ? [...el.options].map((o) => ({ value: o.value, text: o.text.trim(), disabled: o.disabled })) : undefined });
  }
  return out;
};
const FIND = ([sel, describeSrc, visibleSrc, c]) => {
  const describe = eval(`(${describeSrc})`), visible = eval(`(${visibleSrc})`); let n = 0;
  for (const el of document.querySelectorAll(sel)) {
    if (!visible(el)) continue; const d = describe(el);
    if (d.tag === c.tag && d.label === c.label && ++n === c.occurrence) return el;
  }
  return null;
};
const SIG = () => {
  const crumbs = document.querySelector(".org-crumbs b, .phead h1, h1")?.textContent?.trim() ?? "";
  const active = document.querySelector('button.nav[aria-current="page"]')?.textContent?.trim() ?? "";
  const dialogs = document.querySelectorAll('[role="dialog"], [role="alertdialog"], dialog[open], [role="menu"], [role="listbox"]').length;
  const tabs = [...document.querySelectorAll('[role="tab"][aria-selected="true"]')].map((t) => t.textContent.trim()).join("|");
  const ctx = document.querySelector(".scope-choose h2")?.textContent?.trim()
    || [[...document.querySelectorAll(".scn-chip.on")].map((t) => t.textContent.trim()).join("|"), document.querySelector("#scn-type")?.value ? "type=" + document.querySelector("#scn-type").value : "", document.querySelector("#scope-location") ? "loc=" + (document.querySelector("#scope-location").selectedOptions[0]?.text ?? "") : ""].filter(Boolean).join(" ");
  const toast = [...document.querySelectorAll(".toast, .toasts > *")].map((t) => t.textContent.trim()).join(" | ").slice(0, 160);
  return { url: location.search, crumbs, active, dialogs, tabs, ctx, toast };
};
const ARGS = [SELECTOR, describe.toString(), visible.toString()];

async function openVariant(browser, v) {
  const s = await openPage(browser, v.url);
  if (v.setup) await v.setup(s.page);
  await s.page.waitForTimeout(400);
  s.idle = await s.page.evaluate(async () => {
    let mut = 0; const calls = window.__E2E.calls.length;
    const obs = new MutationObserver((list) => { mut += list.length; });
    obs.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    await new Promise((r) => setTimeout(r, 1300)); obs.disconnect();
    return { mut, calls: window.__E2E.calls.length - calls };
  });
  return s;
}

async function testControl(browser, v, c, option) {
  const { context, page, errors, idle } = await openVariant(browser, v);
  const res = { label: c.label, tag: c.tag, occurrence: c.occurrence, option: option?.text, shell: c.shell };
  try {
    const el = (await page.evaluateHandle(FIND, [...ARGS, c])).asElement();
    if (!el) { res.outcome = "missing"; res.note = "Not present on a fresh load (depends on async data or state)."; return res; }
    const shot = `${v.id}-${String(c.idx).padStart(3, "0")}${option ? "-o" + option.i : ""}.png`;
    await el.scrollIntoViewIfNeeded().catch(() => {});
    await el.screenshot({ path: path.join(OUT, "shots", shot), timeout: 2000 }).then(() => { res.shot = shot; }).catch(() => {});
    const before = await page.evaluate(SIG);
    await page.evaluate(() => {
      window.__E2E.calls = []; window.__E2E.mut = 0; window.__E2E.obs?.disconnect();
      window.__E2E.obs = new MutationObserver((list) => { window.__E2E.mut += list.length; });
      window.__E2E.obs.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    });
    const errsBefore = errors.length;
    if (c.disabled) res.outcome = "disabled";
    else if (c.tag.startsWith("select")) await el.selectOption(option.value, { timeout: 2500 });
    else if (/input\[(text|search|number|date)\]|textarea/.test(c.tag)) { await el.fill(c.tag.includes("number") ? "5" : c.tag.includes("date") ? "2026-01-01" : "test", { timeout: 2500 }); await el.press("Enter").catch(() => {}); }
    else await el.click({ timeout: 2500 });
    await page.waitForTimeout(1300);
    const after = await page.evaluate(SIG);
    const meta = await page.evaluate(() => ({ calls: window.__E2E.calls.map((x) => ({ cmd: x.cmd, error: x.error })), mut: window.__E2E.mut }));
    Object.assign(res, { calls: meta.calls, mut: meta.mut, idle, errors: errors.slice(errsBefore) });
    if (res.outcome !== "disabled") {
      const navigated = before.url !== after.url || before.crumbs !== after.crumbs || before.active !== after.active || before.tabs !== after.tabs;
      if (before.ctx !== after.ctx) res.ctxChange = `${before.ctx || "—"} → ${after.ctx || "—"}`;
      if (after.toast && after.toast !== before.toast) res.toast = after.toast;
      const backendErr = meta.calls.filter((x) => x.error);
      res.outcome = res.errors.some((e) => e.startsWith("PAGEERROR")) ? "crash"
        : backendErr.length && backendErr.every((x) => /No sample data/.test(x.error)) ? "mock-gap"
        : backendErr.length ? "backend-error"
        : navigated ? "navigated" : after.dialogs > before.dialogs ? "opened"
        : (meta.mut > idle.mut + 2 || meta.calls.length > idle.calls || before.ctx !== after.ctx || res.toast) ? "changed" : "no-effect";
      if (navigated) res.nav = `${before.crumbs || before.url} → ${after.crumbs || after.url}${before.tabs !== after.tabs ? ` (tab: ${after.tabs})` : ""}${after.ctx ? ` [${after.ctx}]` : ""}`;
    }
    if (["crash", "backend-error", "no-effect"].includes(res.outcome)) {
      const full = shot.replace(".png", "-after.png");
      await page.screenshot({ path: path.join(OUT, "shots", full) }).then(() => { res.afterShot = full; }).catch(() => {});
    }
  } catch (e) {
    res.outcome = "not-clickable"; res.note = String(e.message).split("\n")[0].slice(0, 200);
  } finally { await context.close(); }
  return res;
}

async function pool(items, n, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } }));
  return out;
}

const browser = await launch();
const summary = [];
for (const v of VARIANTS) {
  if (only && !only.includes(v.id)) continue;
  const t0 = Date.now();
  const s = await openVariant(browser, v);
  await s.page.screenshot({ path: path.join(OUT, "shots", `${v.id}-page.png`), fullPage: true });
  const controls = (await s.page.evaluate(ENUM, ARGS)).map((c, idx) => ({ ...c, idx }));
  const loadCalls = await s.page.evaluate(() => window.__E2E.calls.map((x) => ({ cmd: x.cmd, error: x.error })));
  const loadErrors = [...s.errors];
  await s.context.close();
  const tasks = [];
  for (const c of controls) {
    if (c.shell && v.id !== "overview") continue; // the sidebar is tested once, on Overview
    if (c.tag.startsWith("select") && c.options?.length) c.options.slice(0, 10).forEach((o, i) => tasks.push([c, { ...o, i }]));
    else tasks.push([c, null]);
  }
  const results = await pool(tasks, 5, ([c, o]) => testControl(browser, v, c, o));
  fs.writeFileSync(path.join(OUT, `${v.id}.json`), JSON.stringify({ variant: { id: v.id, title: v.title, url: v.url }, controls, loadCalls, loadErrors, results, ms: Date.now() - t0 }, null, 1));
  summary.push({ id: v.id, n: results.length, ms: Date.now() - t0 });
  console.log(`${v.id}: ${results.length} interactions in ${Math.round((Date.now() - t0) / 1000)}s`);
}
await browser.close();
fs.writeFileSync(path.join(OUT, "summary.json"), JSON.stringify(summary, null, 1));
