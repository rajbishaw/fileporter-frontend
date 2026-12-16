import assert from "node:assert/strict";
import test from "node:test";
import { staleScanMessages } from "../src/lib/scanStaleness.ts";

test("unknown staleness does not claim that files changed", () => {
  for (const count of [0, undefined]) {
    assert.deepEqual(staleScanMessages(count), {
      status: "May be outdated",
      overview: "Scan may be outdated · Rescan",
      scan: "Your scan may be outdated. Rescan to check for changes.",
    });
  }
});

test("recorded or live watcher changes use confirmed wording", () => {
  const confirmed = {
    status: "Out of date",
    overview: "Files changed · Rescan",
    scan: "Files have changed since your last scan.",
  };
  assert.deepEqual(staleScanMessages(2), confirmed);
  assert.deepEqual(staleScanMessages(0, true), confirmed);
});
