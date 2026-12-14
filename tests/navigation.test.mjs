import assert from "node:assert/strict";
import test from "node:test";
import { locationSearch, parseLocation } from "../src/lib/navigation.ts";

test("Organize context round-trips through the URL", () => {
  const search = locationSearch("scan", { focus: "large", kind: "video" });
  assert.equal(search, "?page=scan&show=large&type=video");
  assert.deepEqual(parseLocation(search), { page: "scan", filter: { focus: "large", kind: "video" } });
});

test("other pages and unknown values carry no Organize filter", () => {
  assert.equal(locationSearch("overview", { focus: "large" }), "?page=overview");
  assert.deepEqual(parseLocation("?page=history&show=large"), { page: "history", filter: null });
  assert.deepEqual(parseLocation("?page=scan&show=nope&type=x"), { page: "scan", filter: null });
  assert.equal(parseLocation("?page=nowhere"), null);
  assert.equal(parseLocation(""), null);
});
