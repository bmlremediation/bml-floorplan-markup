// v7.8 item 6 — tape-seal containment (price list containment_tape_seal_each, CONT7): method per barrier.
import { test } from "node:test";
import assert from "node:assert/strict";
import { project } from "./fixtures.mjs";
import { exportFromProject } from "./harness.mjs";

test("default zip wall; tape seal exported per barrier; count and lengths unchanged", () => {
  const j = project();
  const r = j.room("Bedroom 3");
  j.line("containment", r, 0, 0, 1.2, 0);
  j.line("containment", r, 0, 1, 0, 1.82, { containMethod: "tape_seal" });
  const room = exportFromProject(j.p).rooms[0];
  assert.equal(room.containment_count, 2);
  assert.deepEqual(room.containment_barriers.map((b) => [b.length_m, b.method]), [[1.2, "zip_wall"], [0.82, "tape_seal"]]);
});

test("a barrier saved before v7.8 (no containMethod) reads as zip wall", () => {
  const j = project(); j.line("containment", j.room("A"), 0, 0, 2, 0);
  assert.equal(exportFromProject(j.p).rooms[0].containment_barriers[0].method, "zip_wall");
});

test("v8.1: a wall with no zip is its own method, the same length and count as a zip wall", () => {
  const j = project();
  const r = j.room("Bedroom 3");
  j.line("containment", r, 0, 0, 1.2, 0, { containMethod: "no_zip" });
  j.line("containment", r, 0, 1, 2.4, 1);
  const room = exportFromProject(j.p).rooms[0];
  assert.equal(room.containment_count, 2);
  assert.deepEqual(room.containment_barriers.map((b) => [b.length_m, b.method]), [[1.2, "no_zip"], [2.4, "zip_wall"]]);
});
