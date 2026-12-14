import assert from "node:assert/strict";
import test from "node:test";
import { megabytesPerSecondToKbps, resumeNeedsRetry, transferSpeed, transferStateLabel } from "../src/lib/transfers.ts";

test("transfer speed shows time left and waits for the first measurement", () => {
  assert.equal(transferSpeed({ bytesDone: 0, totalBytes: 10, filesDone: 0, fileCount: 1 }), "Starting…");
  assert.equal(transferSpeed({ bytesPerSecond: 48e6, secondsLeft: 176 }), "48.0 MB/s · about 3 min left");
  assert.equal(transferSpeed({ bytesPerSecond: 48e6, secondsLeft: 3900 }), "48.0 MB/s · about 1 h 5 min left");
});

test("interrupted transfers read as paused with their reason", () => {
  assert.equal(transferStateLabel("interrupted", "slept"), "Paused · This computer slept");
  assert.equal(transferStateLabel("resuming"), "Reconnecting…");
});

test("only unresumable errors fall back to sending everything again", () => {
  assert.equal(resumeNeedsRetry({ code: "E_NOT_FOUND" }), true);
  assert.equal(resumeNeedsRetry({ code: "E_PROTOCOL_MISMATCH" }), true);
  assert.equal(resumeNeedsRetry({ code: "E_PEER_DISCONNECTED" }), false);
  assert.equal(megabytesPerSecondToKbps(10), 80000);
});
