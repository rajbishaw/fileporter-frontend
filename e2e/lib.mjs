// Shared helpers for the E2E suite: a browser page wired to the fixture mock backend (public/__fp-mock.js).
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const BASE = process.env.E2E_BASE ?? "http://localhost:1420";
const HARNESS = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "harness.js"), "utf8");

/** Runs in the page before the app: loads the mock, applies fixture overrides and records every backend call. */
const INSTRUMENT = (overrides) => {
  window.__E2E = { calls: [], errors: [] };
  for (const [cmd, patch] of Object.entries(overrides ?? {})) {
    const base = window.__FP_FIXTURES__[cmd];
    window.__FP_FIXTURES__[cmd] = patch && typeof patch === "object" && !Array.isArray(patch) && base && typeof base === "object" ? { ...base, ...patch } : patch;
  }
  const inner = window.__TAURI_INTERNALS__.invoke.bind(window.__TAURI_INTERNALS__);
  window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
    const entry = { cmd, req: args?.req ?? null };
    window.__E2E.calls.push(entry);
    const custom = window.__E2E_RESPOND__?.(cmd, args);
    if (custom !== undefined) return structuredClone(custom);
    try { return await inner(cmd, args); } catch (e) { entry.error = e?.message ?? String(e); throw e; }
  };
};

export async function launch() {
  return chromium.launch({ channel: process.env.E2E_CHANNEL ?? "chrome" });
}

/**
 * Opens a page on the mock backend. `options.overrides` patches fixtures; `options.respond` is a function source
 * `(cmd, args) => value | undefined` evaluated in the page; `options.storage` seeds localStorage.
 */
export async function openPage(browser, url, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(`PAGEERROR: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" && !/favicon|DevTools/.test(m.text())) errors.push(m.text().slice(0, 300)); });
  page.on("dialog", (d) => { errors.push(`NATIVE ${d.type()}: ${d.message()}`); d.dismiss().catch(() => {}); });
  if (options.storage) await page.addInitScript((entries) => { for (const [k, v] of Object.entries(entries)) localStorage.setItem(k, v); }, options.storage);
  await page.addInitScript({ content: HARNESS });
  await page.addInitScript(INSTRUMENT, options.overrides ?? {});
  if (options.respond) await page.addInitScript({ content: `window.__E2E_RESPOND__ = ${options.respond};` });
  await page.goto(BASE + url, { waitUntil: "networkidle" });
  await page.waitForTimeout(900);
  return { context, page, errors };
}

export const calls = (page) => page.evaluate(() => window.__E2E.calls.map((c) => ({ cmd: c.cmd, req: c.req, error: c.error })));
export const resetCalls = (page) => page.evaluate(() => { window.__E2E.calls = []; });

/** Clean up → Entire computer, from the start screen. */
export async function chooseEntireComputer(page) {
  const card = page.getByRole("button", { name: /Entire computer/ }).first();
  if (await card.count()) { await card.click(); await page.waitForTimeout(1300); }
}
