// v7.8 item 7 — window-type AC marker (Jordan 6 Nov 2026, BMLJ00559: contained in situ, no cost, no line).
import { test } from "node:test";
import assert from "node:assert/strict";
import { project } from "./fixtures.mjs";
import { exportFromProject } from "./harness.mjs";

test("window_ac_count per room and on property, beside the split AC counts", () => {
  const j = project();
  const r = j.room("Bedroom 2");
  j.rect("condition2", r, 0, 0, 3, 3);
  j.p.markers.push({ id: 50, kind: "window_ac", room: r, floorId: "f1", x: 1, y: 1 },
                   { id: 51, kind: "window_ac", room: r, floorId: "f1", x: 2, y: 1 });
  const e = exportFromProject(j.p);
  assert.equal(e.rooms[0].window_ac_count, 2);
  assert.equal(e.property.window_ac_count, 2);
  assert.equal(e.property.split_ac_decon_insitu_count, 0);
  assert.equal(e.property.ac_split_units, 0, "never folded into the split AC alias");
});

test("a job with no window units exports 0", () => {
  const j = project(); j.rect("condition2", j.room("A"), 0, 0, 2, 2);
  assert.equal(exportFromProject(j.p).property.window_ac_count, 0);
});
