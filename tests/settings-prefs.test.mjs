import assert from "node:assert/strict";
import test from "node:test";
import { changedBackendSettings } from "../src/lib/settingsPrefs.ts";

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
