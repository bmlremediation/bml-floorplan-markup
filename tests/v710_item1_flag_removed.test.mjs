// v7.10 item 1 (Jordan 14 Dec 2026, BMLJ00879): the C2_SURFACE_OVER_STRIPPED flag is removed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { project } from "./fixtures.mjs";
import { exportFromProject } from "./harness.mjs";

// A whole-room Condition 2 clean with one short wall strip: C2 surface is far more than 6x the stripped area,
// which is the case the old flag fired on.
function wholeRoomCleanLocalStrip() {
  const j = project();
  const r = j.room("Master Suite");
  j.rect("condition2", r, 0, 0, 4, 4);
  j.line("wall_strip", r, 0, 0, 1, 0);
  return exportFromProject(j.p);
}

test("a whole-room C2 clean with a local strip raises no C2_SURFACE_OVER_STRIPPED flag", () => {
  const e = wholeRoomCleanLocalStrip();
  const room = e.rooms[0];
  const stripped = (room.wall_strip_m2 || 0) + (room.ceiling_strip_m2 || 0) + (room.floor_strip_m2 || 0);
  assert.ok(stripped > 0 && room.condition2_surface_m2 > 6 * stripped, "fixture must be the old trigger case");
  assert.ok(!e.flags.some((f) => f.code === "C2_SURFACE_OVER_STRIPPED"));
});

test("the quantities are untouched: C2 net is still surface minus the stripped area", () => {
  const room = wholeRoomCleanLocalStrip().rooms[0];
  const stripped = (room.wall_strip_m2 || 0) + (room.ceiling_strip_m2 || 0) + (room.floor_strip_m2 || 0);
  assert.equal(room.condition2_net_m2, Math.round((room.condition2_surface_m2 - stripped) * 100) / 100);
  assert.equal(room.condition2_m2, room.condition2_net_m2);
});

test("the other C2 guards still fire: no ceiling height set is still an ERROR", () => {
  const j = project();
  j.rect("condition2", j.room("A", ""), 0, 0, 2, 2);
  assert.ok(exportFromProject(j.p).flags.some((f) => f.code === "C2_NO_CEILING_HEIGHT" && f.severity === "ERROR"));
});

test("source reads v7.10 and the v7_10_model note is carried", () => {
  const e = wholeRoomCleanLocalStrip();
  assert.equal(e.source, "bml-floorplan-markup v7.10");
  assert.match(e.v7_10_model, /C2_SURFACE_OVER_STRIPPED/);
});
