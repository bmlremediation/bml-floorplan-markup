// v7.8 item 8 — the contents inventory flag starts OFF on a new job (Jordan 18 Nov 2026); stored jobs keep theirs.
// v8.3 — the choice now lives in property.contents; the old key is mapped across on load.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_PROPERTY, contentsOf, migrateProperty } from "../src/quantities.js";

test("a new job (DEFAULT_PROPERTY) is not selected", () => {
  assert.deepEqual(contentsOf(DEFAULT_PROPERTY), { base: "", base_inventory: false, options: [] });
});

test("an existing job keeps its stored value", () => {
  assert.equal(contentsOf(migrateProperty({ contents_inventory: "included" })).base_inventory, true);
  assert.deepEqual(contentsOf(migrateProperty({ contents_inventory: "optional" })).options, ["inventory"]);
  assert.equal(contentsOf(migrateProperty({ contents_inventory: true })).base_inventory, true);
});
