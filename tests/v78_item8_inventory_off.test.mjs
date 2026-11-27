// v7.8 item 8 — the contents inventory flag starts OFF on a new job (Jordan 18 Nov 2026); stored jobs keep theirs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_PROPERTY, inventoryOfProperty, migrateProperty } from "../src/quantities.js";

test("a new job (DEFAULT_PROPERTY) is not selected", () => {
  assert.equal(DEFAULT_PROPERTY.contents_inventory, false);
  assert.equal(inventoryOfProperty(DEFAULT_PROPERTY), "");
});

test("an existing job keeps its stored value", () => {
  assert.equal(inventoryOfProperty(migrateProperty({ contents_inventory: "included" })), "included");
  assert.equal(inventoryOfProperty(migrateProperty({ contents_inventory: "optional" })), "optional");
  assert.equal(inventoryOfProperty(migrateProperty({ contents_inventory: true })), "included");
});
