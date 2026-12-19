// Assertion suite: one check per bug fixed from the 15 Dec E2E report, plus core regressions.
// Usage: npm run dev (in another terminal), then `npm run e2e:checks`. Exits non-zero if any check fails.
import fs from "node:fs";
import { calls, chooseEntireComputer, launch, openPage, resetCalls } from "./lib.mjs";

const results = [];
async function check(id, title, fn) {
  const started = Date.now();
  try { const detail = await fn(); results.push({ id, title, ok: true, detail: detail ?? "", ms: Date.now() - started }); console.log(`✔ ${id} ${title}`); }
  catch (e) { results.push({ id, title, ok: false, detail: String(e.message ?? e).split("\n")[0], ms: Date.now() - started }); console.log(`✘ ${id} ${title}\n    ${String(e.message ?? e).split("\n")[0]}`); }
}
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };

const browser = await launch();
const use = async (url, options, fn) => {
  const s = await openPage(browser, url, options);
  try { return await fn(s.page, s.errors); } finally { await s.context.close(); }
};

await check("BUG-01", "Clean up doesn't load every indexed file", () => use("/?page=scan", {}, async (page) => {
  await resetCalls(page);
  await chooseEntireComputer(page);
  await page.waitForTimeout(1500);
  const bulk = (await calls(page)).filter((c) => c.cmd === "files_list" && c.req?.limit === 500);
  expect(bulk.length === 0, `files_list {limit:500} called ${bulk.length}×`);
  return "no bulk files_list calls";
}));

await check("BUG-02", "See suggestions opens a usable popup (no ‘missing files’ block)", () => use("/?page=overview", {}, async (page) => {
  await page.getByRole("button", { name: /See suggestions/ }).click();
  await page.waitForTimeout(1500);
  expect(await page.getByText("Suggestions", { exact: true }).first().isVisible(), "popup not open");
  expect(!(await page.getByText(/previewed files are missing/).count()), "‘missing from the scan results’ banner shown");
  return "popup open, no missing-files banner";
}));

await check("BUG-03/04", "Storage Analytics is enabled in development without automatically re-indexing", () => use("/?page=storage", {}, async (page) => {
  expect(await page.getByRole("button", { name: /Refresh disk space/ }).isVisible(), "live Storage is not shown");
  expect(!(await calls(page)).some((c) => c.cmd === "files_scan"), "files_scan triggered");
  return "live controls shown, no automatic scans";
}));

await check("STORAGE-PREVIEW", "Known-space cleanup requires an explicit preview", () => use("/?page=storage", {
  overrides: {
    app_ping: { commands: ["storage_volumes", "space_insights", "space_insights_preview"] },
    storage_volumes: { supported: true, volumes: [] },
    space_insights: { supported: true, measuredAt: "2026-12-16T00:00:00Z", measuredBytes: 100, complete: true, items: [
      { id: "user-caches", label: "User cache", location: "~/Library/Caches", status: "measured", bytes: 100, fileCount: 1, sizeBasis: "allocated" },
    ] },
    space_insights_preview: { planId: "plan-e2e", kind: "cleanup", title: "Review cached file", actions: [
      { actionId: "a1", action: "trash", fileId: "f1", name: "cache.tmp", from: "/Users/example/Library/Caches/cache.tmp", sizeBytes: 100 },
    ], actionCount: 1, conflictCount: 0, totalBytes: 100, needsReplaceConfirmation: false, createdAt: "2026-12-16T00:00:00Z", expiresAt: "2099-12-16T00:00:00Z" },
  },
}, async (page) => {
  await page.getByText("User cache").waitFor();
  await page.getByRole("button", { name: "Preview cleanup" }).click();
  await page.getByText("Review cached file").waitFor();
  const invoked = await calls(page);
  expect(invoked.some((c) => c.cmd === "space_insights_preview" && c.req?.ids?.[0] === "user-caches"), "preview request missing");
  expect(!invoked.some((c) => c.cmd === "operation_apply" || c.cmd === "files_scan"), "preview unexpectedly applied or scanned files");
  return "selected cache was previewed; nothing applied";
}));

await check("BUG-05", "To organise banner total matches the chip", () => use("/?page=scan&show=organise", {}, async (page) => {
  await chooseEntireComputer(page);
  await page.waitForTimeout(1200);
  const chip = (await page.locator(".scn-chip.on").first().innerText()).replace(/\D+/g, " ").trim().split(" ").pop();
  const banner = await page.locator(".scn-context-text").first().innerText();
  expect(new RegExp(`\\b${chip} files?\\b`).test(banner), `chip ${chip} vs banner “${banner.replace(/\s+/g, " ")}”`);
  return `chip ${chip} = banner`;
}));

await check("BUG-06", "Overview “Files changed · Rescan” starts a rescan", () => use("/?page=overview",
  { overrides: { overview_summary: { latestScan: { scanId: "scan-5b10e2d4", folderId: "fld-downloads", folderName: "Downloads", filesScanned: 1284, foldersScanned: 37, totalBytes: 18400000000, finishedAt: "2026-12-12T09:31:12Z", stale: true, changedSinceScan: 12 } } } },
  async (page) => {
    await resetCalls(page);
    await page.getByRole("button", { name: /Files changed/ }).click();
    await page.waitForTimeout(800);
    const scan = (await calls(page)).find((c) => c.cmd === "files_scan");
    expect(scan?.req?.folderId === "fld-downloads", "files_scan not called for the stale folder");
    return "files_scan(fld-downloads)";
  }));

await check("BUG-07", "Rules use the saved name-clash setting", () => use("/?page=rules", {}, async (page) => {
  expect(!(await page.locator("#rules-conflict").count()), "unsaved conflict dropdown still present");
  await page.getByRole("button", { name: /Change in Settings/ }).click();
  await page.waitForTimeout(600);
  expect(await page.locator("#conflict-policy").count(), "did not open Settings → General");
  return "links to Settings";
}));

await check("BUG-08", "Large = 0 here points to locations that have large files", () => use("/?page=scan&show=large", {
  storage: { "fileporter.knownScans.v1": JSON.stringify({ "fld-pictures": { scanId: "scan-pictures", folderId: "fld-pictures", folderName: "Pictures", filesScanned: 10, foldersScanned: 1, totalBytes: 1, finishedAt: "2026-12-12T09:31:12Z", stale: false, changedSinceScan: 0 } }) },
  respond: `(cmd, args) => cmd === "files_list" && args.req.minSize ? { items: [], total: 0 } : cmd === "suggestions_list" ? { items: [], totals: [{ kind: "large", count: args.req.scanId === "scan-pictures" ? 7 : 0, bytes: args.req.scanId === "scan-pictures" ? 7e9 : 0 }], duplicatesChecked: true } : undefined`,
}, async (page) => {
  await chooseEntireComputer(page);
  await page.waitForTimeout(1500);
  const hint = page.getByRole("button", { name: /7 in Pictures/ });
  expect(await hint.count(), "no ‘7 in Pictures · Show’ hint");
  return "hint shown";
}));

await check("BUG-09", "Top nav Clean tab has no raw file-count badge", () => use("/?page=overview", {}, async (page) => {
  const badge = await page.locator("button.topnav-tab", { hasText: "Clean" }).locator(".topnav-badge").count();
  expect(badge === 0, "badge still shown");
}));

await check("BUG-10", "Device details values wrap instead of clipping", () => use("/?page=devices", {}, async (page) => {
  await page.locator(".nd-details summary").first().click();
  const ws = await page.locator(".nd-details[open] dd").first().evaluate((el) => getComputedStyle(el).whiteSpace);
  expect(ws === "normal", `white-space is ${ws}`);
}));

await check("BUG-11", "Selection bar leaves room for the last rows", () => use("/?page=scan&show=duplicates", {}, async (page) => {
  await chooseEntireComputer(page);
  await page.waitForTimeout(1200);
  await page.getByRole("checkbox", { name: /^Select backup \(1\)/ }).click();
  await page.waitForTimeout(400);
  const pad = await page.locator(".org-pane:not([hidden]) .org-groups").first().evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom));
  expect(pad >= 56, `padding-bottom ${pad}px`);
}));

await check("BUG-12", "Prototype Mode/Platform switches are hidden in the desktop app", () => use("/?page=overview", {}, async (page) => {
  expect(!(await page.getByRole("group", { name: "Preview mode" }).count()), "Mode switch visible");
  expect(!(await page.getByRole("group", { name: "Preview platform" }).count()), "Platform switch visible");
}));

await check("BUG-13", "Storage bar segments open Clean up on that type", () => use("/?page=overview", {}, async (page) => {
  await page.locator(".ov-seg").first().click();
  await page.waitForTimeout(1500);
  const type = await page.locator("#scn-type").inputValue().catch(() => "");
  expect(type !== "", "did not land on Clean up with a Type filter");
  return `Type = ${type}`;
}));

await check("BUG-14", "History “Trim history…” is not called “Clean up…”", () => use("/?page=history", {}, async (page) => {
  expect(await page.locator("summary", { hasText: "Trim history" }).count(), "label not renamed");
  expect(!(await page.locator("summary", { hasText: /^Clean up/ }).count()), "old label still present");
}));

await check("BUG-15", "Apply with a Type applies the plan shown (no new preview at click time)", () => use("/?page=scan&show=organise&type=image", {}, async (page) => {
  await chooseEntireComputer(page);
  await page.waitForTimeout(1500);
  await page.getByRole("button", { name: /^Apply changes/ }).click();
  await resetCalls(page);
  await page.getByRole("button", { name: /^Move files/ }).click();
  await page.waitForTimeout(800);
  const after = await calls(page);
  expect(after.some((c) => c.cmd === "operation_apply"), "operation_apply not called");
  expect(!after.some((c) => c.cmd === "categorize_preview" && c.req?.kinds), "a new per-type preview was created at click time");
}));

await check("BUG-16", "Prototype labels say Clean up, not “Scan & Organize”", async () => {
  const src = fs.readFileSync(new URL("../src/components/ui.tsx", import.meta.url), "utf8") + fs.readFileSync(new URL("../src/pages/Scan.tsx", import.meta.url), "utf8");
  expect(!src.includes("Scan & Organize"), "old label in source");
});

// Regressions
const PAGES = ["overview", "review", "apps", "scan", "rules", "history", "devices", "transfers", "settings", "storage", "ai", "search", "qr"];
await check("REG-01", "Every page loads without runtime or console errors", async () => {
  const bad = [];
  for (const p of PAGES) await use(`/?page=${p}`, {}, async (page, errors) => { await page.waitForTimeout(400); if (errors.length) bad.push(`${p}: ${errors[0]}`); });
  expect(!bad.length, bad.join(" | "));
  return `${PAGES.length} pages clean`;
});

await check("REG-02", "Every top-nav tab navigates", () => use("/?page=overview", {}, async (page) => {
  for (const label of ["Apps", "Organize", "Transfer", "History", "Clean"]) {
    await page.locator("button.topnav-tab", { hasText: label }).first().click();
    await page.waitForTimeout(500);
    const current = await page.locator('button.topnav-tab[aria-current="page"]').innerText();
    expect(current.includes(label), `${label} → ${current}`);
  }
  await page.getByRole("button", { name: "Settings" }).click();
  await page.waitForTimeout(500);
  expect(await page.locator('button.topnav-icon[aria-current="page"]').count() === 1, "Settings not current");
}));

await check("REG-03", "Transfers tabs switch and Send starts the 6-step flow", () => use("/?page=transfers", {}, async (page) => {
  for (const tab of ["Incoming", "Outgoing", "History", "Send"]) {
    await page.getByRole("tab", { name: new RegExp(tab) }).click();
    await page.waitForTimeout(300);
    expect(await page.getByRole("tab", { name: new RegExp(tab) }).getAttribute("aria-selected") === "true", `${tab} not selected`);
  }
  expect(await page.getByText(/Choose files/).first().isVisible(), "Send step 1 missing");
}));

await check("REG-04", "Clean up chips, Type dropdown, Clear filter and back link work", () => use("/?page=scan", {}, async (page) => {
  await chooseEntireComputer(page);
  for (const chip of ["To organise", "Duplicates", "Large"]) {
    await page.locator(".scn-chip", { hasText: chip }).click(); await page.waitForTimeout(500);
    expect((await page.locator(".scn-chip.on").innerText()).includes(chip), `${chip} chip not active`);
  }
  await page.getByRole("button", { name: /Clear filter/ }).click(); await page.waitForTimeout(400);
  await page.locator("#scn-type").selectOption("image"); await page.waitForTimeout(500);
  expect(await page.locator("#scn-type").inputValue() === "image", "Type filter not applied");
  await page.locator(".scope-back").click(); await page.waitForTimeout(500);
  expect(await page.getByText("What do you want to clean up?").isVisible(), "back link didn't return to the start screen");
}));

await check("REG-05", "Old deep links redirect to Clean up views", async () => {
  for (const [url, chip] of [["/?page=duplicates", "Duplicates"], ["/?page=categories", "To organise"]]) {
    await use(url, {}, async (page) => {
      await chooseEntireComputer(page);
      expect((await page.locator(".scn-chip.on").innerText().catch(() => "")).includes(chip), `${url} → not ${chip}`);
    });
  }
});

await check("REG-06", "Organise Apply → Move starts the operation", () => use("/?page=scan&show=organise", {}, async (page) => {
  await chooseEntireComputer(page);
  await page.waitForTimeout(1200);
  await page.getByRole("button", { name: /^Apply changes/ }).click();
  await resetCalls(page);
  await page.getByRole("button", { name: /^Move files/ }).click();
  await page.waitForTimeout(600);
  expect((await calls(page)).some((c) => c.cmd === "operation_apply"), "operation_apply not called");
}));

await check("REG-07", "Update banner “Later” dismisses it", () => use("/?page=overview", {}, async (page) => {
  const later = page.getByRole("button", { name: /^Later$/ });
  if (!(await later.count())) return "no update banner in fixtures";
  await later.click(); await page.waitForTimeout(400);
  expect(!(await page.getByRole("button", { name: /Restart to update/ }).count()), "banner still visible");
}));

await check("REG-08", "Scope popover and device/history expanders open", () => use("/?page=scan", {}, async (page) => {
  await chooseEntireComputer(page);
  await page.getByRole("button", { name: /Change what you work with/ }).click(); await page.waitForTimeout(300);
  expect(await page.getByText("All accessible files & folders").isVisible(), "scope popover didn't open");
  await page.goto(page.url().replace(/\?.*/, "?page=devices"), { waitUntil: "networkidle" }); await page.waitForTimeout(800);
  await page.locator(".nd-details summary").first().click(); await page.waitForTimeout(200);
  expect(await page.locator(".nd-details[open]").count(), "device Details didn't expand");
}));

await browser.close();
fs.mkdirSync("reports", { recursive: true });
fs.writeFileSync(process.env.E2E_CHECKS_OUT ?? "reports/e2e-checks.json", JSON.stringify({ at: new Date().toISOString(), results }, null, 1));
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
