import assert from "node:assert/strict";
import test from "node:test";
import { dismissalKey, groupSuggestions, plannedSuggestion, reviewSuggestions, suggestionFolder, suggestionPageNumbers } from "../src/lib/suggestions.ts";

const action = {
  actionId: "a1",
  fileId: "f1",
  action: "move",
  name: "song.mp3",
  from: "/Users/example/Downloads/song.mp3",
  to: "/Users/example/Downloads/Audio/song.mp3",
  sizeBytes: 123,
};

test("suggestion locations show the containing folder on both platforms", () => {
  assert.equal(suggestionFolder("/Users/example/Downloads/song.mp3"), "Downloads");
  assert.equal(suggestionFolder("C:\\Users\\example\\Audio\\song.mp3"), "Audio");
  assert.equal(suggestionFolder("song.mp3"), "Unavailable");
});

test("suggestions describe the destination without exposing paths", () => {
  const suggestion = plannedSuggestion(action, "Trash");
  assert.equal(suggestion.destination, "Audio");
  assert.equal(suggestion.explanation, "Move this file into the Audio folder.");
  assert.equal(JSON.stringify(suggestion).includes("/Users/"), false);
  assert.equal(plannedSuggestion({ ...action, to: "C:\\Users\\example\\Audio\\song.mp3" }, "Recycle Bin").destination, "Audio");
});

test("conflict policies describe their actual outcomes", () => {
  const keep = plannedSuggestion({ ...action, conflict: { policy: "keepBoth", resolvedName: "song (2).mp3" } }, "Trash");
  assert.match(keep.warning, /song \(2\)\.mp3/);
  const skip = plannedSuggestion({ ...action, conflict: { policy: "skip" } }, "Trash");
  assert.equal(skip.action, "Skip");
  assert.equal(skip.disabled, true);
  assert.match(skip.explanation, /stay/);
  assert.match(skip.warning, /skipped/);
  const replace = plannedSuggestion({ ...action, conflict: { policy: "replace" } }, "Recycle Bin");
  assert.match(replace.warning, /Recycle Bin and replaced/);
});

test("rename suggestions show the resulting name without its path", () => {
  const suggestion = plannedSuggestion({ ...action, action: "rename", to: "/Users/example/Audio/new.mp3" }, "Trash");
  assert.equal(suggestion.action, "Rename");
  assert.equal(suggestion.explanation, "Rename this file to “new.mp3”.");
});

test("category groups count every suggestion, including skipped conflicts", () => {
  const audio = plannedSuggestion(action, "Trash");
  const image = plannedSuggestion({ ...action, actionId: "a2", to: "/Images/photo.png" }, "Trash");
  const skipped = plannedSuggestion({ ...action, actionId: "a3", conflict: { policy: "skip" } }, "Trash");
  const groups = groupSuggestions([audio, image, skipped]);
  assert.deepEqual([...groups.keys()], ["Audio", "Images"]);
  assert.deepEqual(groups.get("Audio").map((item) => item.id), ["a1", "a3"]);
  assert.equal(groups.get("Images").length, 1);
});

test("pagination includes boundaries and nearby pages without unbounded page buttons", () => {
  assert.deepEqual(suggestionPageNumbers(0, 1), [0]);
  assert.deepEqual(suggestionPageNumbers(0, 10), [0, 1, null, 9]);
  assert.deepEqual(suggestionPageNumbers(5, 10), [0, null, 4, 5, 6, null, 9]);
  assert.deepEqual(suggestionPageNumbers(9, 10), [0, null, 8, 9]);
  assert.deepEqual(suggestionPageNumbers(2, 5), [0, 1, 2, 3, 4]);
});

test("review suggestions use the 500 MB threshold and conservative temporary extensions", () => {
  const file = { id: "f", name: "notes.txt", path: "/notes.txt", location: [], sizeBytes: 499_999_999,
    modifiedAt: "2026-01-01", fileKind: "other", isPlaceholder: false, isSymlink: false };
  assert.deepEqual(reviewSuggestions([file]), []);
  assert.deepEqual(reviewSuggestions([{ ...file, sizeBytes: 500_000_000 }]).map((item) => item.category), ["large"]);
  assert.deepEqual(reviewSuggestions([{ ...file, name: "unfinished.CRDOWNLOAD" }]).map((item) => item.category), ["cleanup"]);
  assert.deepEqual(reviewSuggestions([{ ...file, name: "tmp" }, { ...file, name: "unfinished.tmp", isPlaceholder: true },
    { ...file, name: "unfinished.tmp", isSymlink: true }]), []);
});

test("dismissal keys survive rescans but change when file metadata changes", () => {
  const file = { id: "first", path: "/files/item.tmp", sizeBytes: 20, modifiedAt: "2026-01-01" };
  assert.equal(dismissalKey("cleanup", file), dismissalKey("cleanup", { ...file, id: "next" }));
  assert.notEqual(dismissalKey("cleanup", file), dismissalKey("cleanup", { ...file, modifiedAt: "2026-01-02" }));
  assert.notEqual(dismissalKey("large", file), dismissalKey("cleanup", file));
});
