import assert from "node:assert/strict";
import test from "node:test";
import {
  changedBackendSettings,
  defaultPreviewSettings,
  loadPreviewSettings,
  savePreviewSettings,
} from "../src/lib/settingsPrefs.ts";

test("preview settings round-trip and reject corrupt saved values", () => {
  const storage = new Map();
  globalThis.localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  };
  assert.deepEqual(loadPreviewSettings(), defaultPreviewSettings());
  const settings = { ...defaultPreviewSettings(), pathMode: "full", visible: false };
  savePreviewSettings(settings);
  assert.deepEqual(loadPreviewSettings(), settings);
  storage.set("fileporter.previewSettings", JSON.stringify({ ...settings, pathMode: "invalid" }));
  assert.throws(() => loadPreviewSettings(), /invalid/);
});

test("preview storage failures propagate to the caller", () => {
  globalThis.localStorage = { setItem: () => { throw new Error("storage unavailable"); } };
  assert.throws(() => savePreviewSettings(defaultPreviewSettings()), /storage unavailable/);
});

test("backend patch includes only changed settings", () => {
  const saved = {
    pathDisplayMode: "friendly",
    defaultConflictPolicy: "keepBoth",
    defaultDuplicateAction: "trash",
    deviceName: "Computer",
    discoverable: true,
  };
  assert.deepEqual(changedBackendSettings(saved, { ...saved }), {});
  assert.deepEqual(
    changedBackendSettings(saved, { ...saved, deviceName: "Office", pathDisplayMode: "full" }),
    { pathDisplayMode: "full", deviceName: "Office" },
  );
});

test("backend patch covers 0.7.0 settings and clears the receive folder", () => {
  const saved = {
    deviceName: "Computer", keepAwakeDuringTransfers: true, bandwidthLimitKbps: 0, defaultReceiveFolderId: "fld-1",
    categoryExtensions: { image: ["heic"], audio: ["opus"] }, duplicateExclusions: { folders: ["a"], patterns: [] },
  };
  assert.deepEqual(changedBackendSettings(saved, { ...saved, categoryExtensions: { audio: ["opus"], image: ["heic"] } }), {});
  const { defaultReceiveFolderId: _, ...downloads } = saved;
  assert.deepEqual(changedBackendSettings(saved, { ...downloads, bandwidthLimitKbps: 80000 }), { bandwidthLimitKbps: 80000, defaultReceiveFolderId: "" });
  const { duplicateExclusions: __, ...none } = saved;
  assert.deepEqual(changedBackendSettings(saved, none), { duplicateExclusions: { folders: [], patterns: [] } });
});

test("blank exclusion lines are not saved", () => {
  const saved = { duplicateExclusions: { folders: ["a"], patterns: [] } };
  assert.deepEqual(changedBackendSettings(saved, { duplicateExclusions: { folders: ["a", ""], patterns: [] } }), {});
  assert.deepEqual(changedBackendSettings(saved, { duplicateExclusions: { folders: ["a", " b "], patterns: [""] } }),
    { duplicateExclusions: { folders: ["a", "b"], patterns: [] } });
});

test("category overrides drop blank entries and empty categories", () => {
  const saved = { categoryExtensions: { image: ["heic"] } };
  assert.deepEqual(changedBackendSettings(saved, { categoryExtensions: { image: ["heic", ""] } }), {});
  assert.deepEqual(changedBackendSettings(saved, { categoryExtensions: { image: [""], audio: ["opus"] } }), { categoryExtensions: { audio: ["opus"] } });
  assert.deepEqual(changedBackendSettings(saved, { categoryExtensions: {} }), { categoryExtensions: {} });
});
