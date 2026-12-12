import assert from "node:assert/strict";
import test from "node:test";
import { collectPages } from "../src/backend/paging.ts";

test("collects every page in order", async () => {
  const pages = { a: { items: [2], nextCursor: "b" }, b: { items: [3] } };
  assert.deepEqual(await collectPages({ items: [1], nextCursor: "a" }, async (cursor) => pages[cursor]), [1, 2, 3]);
});

test("rejects repeated cursors and propagates page errors", async () => {
  await assert.rejects(collectPages({ items: [], nextCursor: "a" }, async () => ({ items: [], nextCursor: "a" })), /repeated page cursor/);
  await assert.rejects(collectPages({ items: [], nextCursor: "a" }, async () => { throw new Error("Page failed"); }), /Page failed/);
});
