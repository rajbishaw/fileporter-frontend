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
