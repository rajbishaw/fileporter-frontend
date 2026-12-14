import assert from "node:assert/strict";
import test from "node:test";
import { errorDetail, hiddenNotices, initialSelection, removesEveryCopy } from "../src/lib/duplicates.ts";

const group = (overrides) => ({
  groupId: "g", suggestedKeepId: "a", preselect: true, kept: false, fileCount: 2,
  files: [{ id: "a" }, { id: "b" }], ...overrides,
});

test("only preselected, unkept groups tick extra copies, never the suggested keep", () => {
  assert.deepEqual(initialSelection([group()], {}), { a: false, b: true });
  assert.deepEqual(initialSelection([group({ preselect: false })], {}), { a: false, b: false });
  assert.deepEqual(initialSelection([group({ kept: true })], {}), { a: false, b: false });
  assert.deepEqual(initialSelection([group()], { b: false }), { a: false, b: false });
});

test("unlisted copies count towards keeping one", () => {
  assert.equal(removesEveryCopy(group(), { a: true, b: true }), true);
  assert.equal(removesEveryCopy(group({ fileCount: 3 }), { a: true, b: true }), false);
});

test("hidden-group notices reflect the current filters", () => {
  const page = {
    contextCounts: [{ context: "user", groupCount: 5 }, { context: "project", groupCount: 31900 }, { context: "dependency", groupCount: 0 }],
    smallGroupCount: 1204, keptGroupCount: 3,
  };
  const notices = hiddenNotices(page, { contexts: ["user"], allSizes: false, includeKept: false });
  assert.deepEqual(notices.map((notice) => notice.key), ["contexts", "small", "kept"]);
  assert.match(notices[0].text, /31,900 project groups hidden/);
  assert.deepEqual(hiddenNotices(page, { contexts: ["user", "project", "dependency"], allSizes: true, includeKept: true }), []);
});

test("error details are read safely", () => {
  assert.equal(errorDetail({ code: "E_INVALID_INPUT", details: { groupId: "dup-1" } }, "groupId"), "dup-1");
  assert.equal(errorDetail({ code: "E_INVALID_INPUT", details: ["x"] }, "groupId"), undefined);
});
