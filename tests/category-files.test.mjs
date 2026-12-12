import assert from "node:assert/strict";
import test from "node:test";
import { createThumbnailLoader, fileDate, fileType, inferFileKind, loadFileViewSize, saveFileViewSize } from "../src/lib/categoryFiles.ts";

test("file labels handle missing extensions and dates", () => {
  assert.equal(fileType("photo.jpeg"), "JPEG file");
  assert.equal(fileType(".hidden"), "File");
  assert.equal(fileDate(undefined), "Unavailable");
  assert.equal(fileDate("not a date"), "Unavailable");
});

test("file kinds inferred for selections without scan metadata have safe fallbacks", () => {
  assert.equal(inferFileKind("PHOTO.JPEG"), "image");
  assert.equal(inferFileKind("presentation.pdf"), "document");
  assert.equal(inferFileKind("recording.mov"), "video");
  assert.equal(inferFileKind("unknown.xyz"), "other");
  assert.equal(inferFileKind("no-extension"), "other");
});

test("file view preference persists and rejects invalid stored values", () => {
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  try {
    assert.equal(loadFileViewSize(), "medium");
    for (const size of ["small", "medium", "large"]) {
      saveFileViewSize(size);
      assert.equal(loadFileViewSize(), size);
    }
    values.set("fileporter.fileViewSize", "unknown");
    assert.equal(loadFileViewSize(), "medium");
  } finally {
    delete globalThis.localStorage;
  }
});

test("thumbnail loading is deduplicated and limited to three requests", async () => {
  const pending = [];
  const calls = [];
  const load = createThumbnailLoader((id) => {
    calls.push(id);
    return new Promise((resolve) => pending.push(resolve));
  });
  const results = [load("a"), load("b"), load("c"), load("d"), load("a")];
  assert.deepEqual(calls, ["a", "b", "c"]);
  pending[0]("a-preview");
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(calls, ["a", "b", "c", "d"]);
  pending.slice(1).forEach((resolve) => resolve(null));
  assert.deepEqual(await Promise.all(results), ["a-preview", null, null, null, "a-preview"]);
});

test("failed thumbnail requests may be retried", async () => {
  let attempts = 0;
  const load = createThumbnailLoader(async () => {
    if (++attempts === 1) throw new Error("unavailable");
    return "preview";
  });
  await assert.rejects(load("a"), /unavailable/);
  assert.equal(await load("a"), "preview");
});
