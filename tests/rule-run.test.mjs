import assert from "node:assert/strict";
import test from "node:test";
import { subfolderNames, uniqueFolderName } from "../src/lib/ruleRun.ts";

test("finds folder names directly inside the destination", () => {
  const files = [{ location: ["Projects", "T"] }, { location: ["projects", "T (2)", "deep"] }, { location: ["Projects"] }, { location: ["Other", "T"] }];
  assert.deepEqual([...subfolderNames(files, ["Projects"])].sort(), ["t", "t (2)"]);
  assert.deepEqual([...subfolderNames(files, [])].sort(), ["other", "projects"]);
});

test("picks the next free folder name", () => {
  assert.equal(uniqueFolderName("T", new Set()), "T");
  assert.equal(uniqueFolderName("T", new Set(["t", "t (2)"])), "T (3)");
});
