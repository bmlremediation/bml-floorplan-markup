// v7.8 item 9 — floor covering export carries the option's full label (Jordan 23 Nov 2026, BMLJ00856).
import { test } from "node:test";
import assert from "node:assert/strict";
import { project } from "./fixtures.mjs";
import { exportFromProject } from "./harness.mjs";

test("label beside the value; the priced value and class are unchanged", () => {
  const j = project();
  const r = j.room("Laundry");
  j.rect("floor_strip", r, 0, 0, 2, 2, { floorCov: "carpet_direct_stuck" });
  const room = exportFromProject(j.p).rooms[0];
  assert.equal(room.floor_covering_detail, "carpet_direct_stuck");
  assert.equal(room.floor_covering_type, "carpet_direct_stuck");
  assert.equal(room.floor_covering_label, "Carpet/lino — direct stuck");
  assert.deepEqual(room.floor_strip.shapes, [{ w: 2, l: 2, m2: 4, floor_covering_detail: "carpet_direct_stuck", floor_covering_label: "Carpet/lino — direct stuck" }]);
});

test("no floor strip: label null and floor_strip null", () => {
  const j = project(); j.rect("condition2", j.room("A"), 0, 0, 2, 2);
  const room = exportFromProject(j.p).rooms[0];
  assert.equal(room.floor_covering_label, null);
  assert.equal(room.floor_strip, null);
});
