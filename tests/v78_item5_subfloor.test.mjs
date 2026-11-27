// v7.8 item 5 — subfloor void room type (void_type "subfloor", badge SUBFLOOR).
import { test } from "node:test";
import assert from "node:assert/strict";
import { project } from "./fixtures.mjs";
import { exportFromProject } from "./harness.mjs";
import { VOID_TYPES, voidBadge } from "../src/quantities.js";

test("offered beside the roof void; badge SUBFLOOR", () => {
  assert.deepEqual(VOID_TYPES.map((v) => v.value), ["roof_void", "subfloor"]);
  assert.equal(voidBadge("subfloor"), "SUBFLOOR");
  assert.equal(voidBadge("roof_void"), "ROOF VOID");
});

test("exports void_type subfloor; its scope prices as an ordinary room's", () => {
  const j = project();
  const r = j.room("Subfloor", "0.9", { void_type: "subfloor" });
  j.rect("condition2", r, 0, 0, 4, 5);
  const room = exportFromProject(j.p).rooms[0];
  assert.equal(room.void_type, "subfloor");
  assert.ok(room.condition2_net_m2 > 0);
});

test("never inferred from the name: a room NAMED subfloor stays void_type null", () => {
  const j = project(); const r = j.room("subfloor crawlspace"); j.rect("condition2", r, 0, 0, 2, 2);
  assert.equal(exportFromProject(j.p).rooms[0].void_type, null);
});

test("an unnamed subfloor room raises VOID_ROOM_NOT_NAMED", () => {
  const j = project(); j.room("", "0.9", { void_type: "subfloor" });
  const f = exportFromProject(j.p).flags.find((x) => x.code === "VOID_ROOM_NOT_NAMED");
  assert.match(f.message, /subfloor/);
});
