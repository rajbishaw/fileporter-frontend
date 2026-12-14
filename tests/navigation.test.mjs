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

test("Overview contexts open with their most useful sort, kept in the URL", async () => {
  const { withContextSort } = await import("../src/lib/navigation.ts");
  assert.equal(withContextSort({ focus: "large" }).sort, "largest");
  assert.equal(withContextSort({ focus: "duplicates" }).sort, "largest");
  assert.equal(withContextSort({ focus: "organise" }).sort, "kind");
  assert.equal(withContextSort({ kind: "video" }).sort, "largest");
  assert.equal(withContextSort({ focus: "large", sort: "name" }).sort, "name");
  const search = locationSearch("scan", { focus: "organise", sort: "modified", descending: true });
  assert.equal(search, "?page=scan&show=organise&sort=modified&dir=desc");
  assert.deepEqual(parseLocation(search).filter, { focus: "organise", sort: "modified", descending: true });
  assert.deepEqual(parseLocation("?page=scan&sort=name").filter, null);
});
