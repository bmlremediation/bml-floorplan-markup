// v8.2 (Jordan 23 Dec 2026) — back-to-back wall strips are found from the drawing. Invented geometry only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { project } from "./fixtures.mjs";
import { exportFromProject, stateFromProject } from "./harness.mjs";
import { makeQuantities } from "../src/quantities.js";
import { setPaired, setCavityOwner } from "../src/wallPairs.js";
import { cloneItems } from "../src/interact.js";

const cav = (e, name) => {
  const r = e.rooms.find((x) => x.name === name);
  return [r.wall_cavity_paired_m2, r.wall_cavity_both_faces_m2];
};
const pairsOf = (p) => makeQuantities(stateFromProject(p)).wallPairs().pairs;
const two = () => { const j = project(); return { j, bath: j.room("Bath"), bed: j.room("Bedroom") }; };

test("two faces 90 mm apart are one cavity, counted once; drawing direction does not matter", () => {
  const { j, bath, bed } = two();
  j.line("wall_strip", bath, 0, 0, 2, 0);
  j.line("wall_strip", bed, 2, 0.09, 0, 0.09);
  const e = exportFromProject(j.p);
  assert.deepEqual(cav(e, "Bath"), [4.8, 4.8]);        // equal faces: the first room counts it
  assert.deepEqual(cav(e, "Bedroom"), [4.8, 0]);
  assert.equal(e.rooms[0].wall_strip_m2, 4.8, "removal stays per face");
});

test("different heights and lengths: the frame is the shared length at the lower height, counted on the bigger face", () => {
  const { j, bath, bed } = two();
  j.line("wall_strip", bath, 0, 0, 2, 0, { hgt: 1.2 });
  j.line("wall_strip", bed, 0.5, 0.1, 3.5, 0.1);       // 3 m full height; 1.5 m alongside
  const e = exportFromProject(j.p);
  assert.deepEqual(cav(e, "Bedroom"), [1.8, 1.8]);
  assert.deepEqual(cav(e, "Bath"), [1.8, 0]);
  assert.equal(e.rooms.find((r) => r.name === "Bedroom").wall_cavity_pairs[0].shared_m, 1.5);
});

test("what is not one wall: too far apart, not parallel, a corner touch, another floor, skirting only", () => {
  const cases = [
    (j, a, b) => { j.line("wall_strip", a, 0, 0, 2, 0); j.line("wall_strip", b, 0, 0.6, 2, 0.6); },   // a robe's depth
    (j, a, b) => { j.line("wall_strip", a, 0, 0, 2, 0); j.line("wall_strip", b, 0, 0.1, 2, 0.8); },
    (j, a, b) => { j.line("wall_strip", a, 0, 0, 2, 0); j.line("wall_strip", b, 1.9, 0.1, 4, 0.1); },
    (j, a, b) => { j.line("wall_strip", a, 0, 0, 2, 0); j.line("wall_strip", b, 0, 0.1, 2, 0.1, { floorId: "f2" }); },
    (j, a, b) => { j.line("wall_strip", a, 0, 0, 2, 0); j.line("wall_strip", b, 0, 0.1, 2, 0.1, { skirtingOnly: true }); },
  ];
  for (const [i, draw] of cases.entries()) {
    const { j, bath, bed } = two(); draw(j, bath, bed);
    assert.equal(pairsOf(j.p).length, 0, `case ${i}`);
    assert.ok(exportFromProject(j.p).rooms.every((r) => !("wall_cavity_paired_m2" in r)), `case ${i}`);
  }
});

test("one long wall backs onto two rooms; a stretch of face is never paired twice", () => {
  const j = project();
  const living = j.room("Living"), a = j.room("Bed 1"), b = j.room("Bed 2");
  j.line("wall_strip", living, 0, 0, 6, 0);
  j.line("wall_strip", a, 0, 0.1, 3, 0.1);
  j.line("wall_strip", b, 3, 0.1, 6, 0.1);
  j.line("wall_strip", b, 3, 0.13, 6, 0.13);             // drawn twice: takes nothing more from the living room
  const e = exportFromProject(j.p);
  assert.equal(pairsOf(j.p).length, 2);
  assert.equal(e.rooms.find((r) => r.name === "Living").wall_cavity_paired_m2, 14.4);
  assert.equal(e.rooms.reduce((t, r) => t + (r.wall_cavity_both_faces_m2 || 0), 0), 14.4);
});

test("inside one room: both sides of a partition pair, the same face drawn twice does not", () => {
  const a = project(); const bath = a.room("Bath");
  a.line("wall_strip", bath, 0, 0, 1, 0); a.line("wall_strip", bath, 0, 0.1, 1, 0.1);
  assert.deepEqual(cav(exportFromProject(a.p), "Bath"), [4.8, 2.4]);
  const b = project(); const r = b.room("Bath");
  b.line("wall_strip", r, 0, 0, 1, 0); b.line("wall_strip", r, 0, 0, 1, 0);
  assert.equal(pairsOf(b.p).length, 0);
});

test("unticking separates the two faces, re-ticking joins them; the counting room can be switched", () => {
  const { j, bath, bed } = two();
  const x = j.line("wall_strip", bath, 0, 0, 2, 0), y = j.line("wall_strip", bed, 0, 0.1, 2, 0.1);
  const run = (shapes) => makeQuantities(stateFromProject({ ...j.p, shapes })).buildExport();
  const off = setPaired(j.p.shapes, x.id, y.id, false);
  assert.equal(cav(run(off), "Bath")[0], undefined);
  assert.equal(makeQuantities(stateFromProject({ ...j.p, shapes: off })).wallPairs().dismissed.length, 1);
  assert.deepEqual(cav(run(setPaired(off, y.id, x.id, true)), "Bath"), [4.8, 4.8]);
  const moved = setCavityOwner(j.p.shapes, y.id, x.id);
  assert.deepEqual(cav(run(moved), "Bedroom"), [4.8, 4.8]);
  assert.deepEqual(cav(run(setCavityOwner(moved, x.id, y.id)), "Bath"), [4.8, 4.8]);
  const copy = cloneItems(moved, [], (() => { let id = 500; return () => id++; })());
  assert.ok(copy.shapes.every((s) => !("ownsCavityWith" in s) && !("noPair" in s)));
});

test("insulation ticked on both faces of one wall is charged once, in the room that counts the cavity", () => {
  const { j, bath, bed } = two();
  j.line("wall_strip", bath, 0, 0, 2, 0, { insulationRemoval: true });
  j.line("wall_strip", bed, 0, 0.1, 2, 0.1, { insulationRemoval: true });
  const e = exportFromProject(j.p);
  assert.deepEqual(e.rooms.map((r) => r.wall_insulation_removal_m2), [4.8, 0]);
  assert.equal(e.rooms[1].wall_insulation_shared_m2, 4.8);
  assert.equal(e.property.wall_insulation_removal_m2, 4.8);
});

test("insulation ticked on one face only is charged as before", () => {
  const { j, bath, bed } = two();
  j.line("wall_strip", bath, 0, 0, 2, 0);
  j.line("wall_strip", bed, 0, 0.1, 2, 0.1, { insulationRemoval: true });
  const e = exportFromProject(j.p);
  assert.deepEqual(e.rooms.map((r) => r.wall_insulation_removal_m2), [0, 4.8]);
  assert.ok(e.rooms.every((r) => !("wall_insulation_shared_m2" in r)));
});

test("an uncalibrated floor pairs nothing", () => {
  const { j, bath, bed } = two();
  j.line("wall_strip", bath, 0, 0, 2, 0); j.line("wall_strip", bed, 0, 0.1, 2, 0.1);
  j.p.floors[0].scale = null;
  assert.equal(pairsOf(j.p).length, 0);
});
