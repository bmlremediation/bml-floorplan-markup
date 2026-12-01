// v7.8 item 1 — S = Select / edit, P = Pan (Jordan 27 Nov 2026: "S switches to select/edit, P to pan.")
import { test } from "node:test";
import assert from "node:assert/strict";
import { toolForKey } from "../src/appTools.js";

const canvas = { tagName: "DIV" };
const key = (k, extra = {}) => ({ key: k, target: canvas, ...extra });

test("S and P switch tool, case-insensitive", () => {
  assert.equal(toolForKey(key("s")), "select");
  assert.equal(toolForKey(key("S")), "select");
  assert.equal(toolForKey(key("p")), "pan");
  assert.equal(toolForKey(key("P", { shiftKey: true })), "pan");
});

test("ignored with Ctrl / Cmd / Alt and for other keys (Escape is handled elsewhere, unchanged)", () => {
  assert.equal(toolForKey(key("s", { ctrlKey: true })), null);
  assert.equal(toolForKey(key("p", { metaKey: true })), null);
  assert.equal(toolForKey(key("s", { altKey: true })), null);
  assert.equal(toolForKey(key("Escape")), null);
  assert.equal(toolForKey(key("x")), null);
});

test("ignored while typing in a field (isTyping)", () => {
  for (const tagName of ["INPUT", "TEXTAREA", "SELECT"]) assert.equal(toolForKey({ key: "s", target: { tagName } }), null, tagName);
  assert.equal(toolForKey({ key: "p", target: { tagName: "DIV", isContentEditable: true } }), null);
});
