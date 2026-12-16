// v7.11 (Jordan rulings 11 to 16 Dec 2026): two findings markers, ceiling height guard,
// both-faces wall pairing, and the pure helpers behind the no-dimension label eraser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { project } from "./fixtures.mjs";
import { exportFromProject } from "./harness.mjs";
import { FINDING_KINDS, MARKER_KINDS } from "../src/quantities.js";
import { isDimLabel, isLengthLabel, dimBoxesFromLines, unrotateBox, dedupeBoxes, ringColour } from "../src/dimErase.js";

test("PA-2026-12-11-06: visible water damage and visible mould growth are finding kinds, never equipment", () => {
  const ids = FINDING_KINDS.map((k) => k.id);
  assert.ok(ids.includes("finding_water_damage") && ids.includes("finding_mould_growth"));
  assert.ok(!MARKER_KINDS.some((k) => k.id === "finding_water_damage" || k.id === "finding_mould_growth"));
  const j = project(); const r = j.room("Living");
  j.rect("condition2", r, 0, 0, 3, 3);
  j.p.markers.push({ id: 900, kind: "finding_mould_growth", room: r, floorId: "f1", x: 4, y: 5 });
  j.p.markers.push({ id: 901, kind: "finding_water_damage", room: r, floorId: "f1", x: 6, y: 7 });
  const e = exportFromProject(j.p);
  assert.deepEqual(e.findings.map((f) => f.kind), ["finding_mould_growth", "finding_water_damage"]);
  const counts = Object.entries(e.property).filter(([k]) => k.endsWith("_count")).reduce((a, [, v]) => a + v, 0);
  assert.equal(counts, 0);
});

test("ceiling height 0 or blank raises CEILING_HEIGHT_NOT_SET (ERROR); 2.4 does not", () => {
  for (const ch of ["0", "", "abc"]) {
    const j = project(); const r = j.room("Master bedroom", ch);
    j.line("wall_strip", r, 0, 0, 3, 0);
    const f = exportFromProject(j.p).flags.find((x) => x.code === "CEILING_HEIGHT_NOT_SET");
    assert.ok(f, `ch ${JSON.stringify(ch)}`); assert.equal(f.severity, "ERROR"); assert.equal(f.room, "Master bedroom");
  }
  const ok = project(); ok.line("wall_strip", ok.room("Bed", "2.4"), 0, 0, 3, 0);
  assert.ok(!exportFromProject(ok.p).flags.some((x) => x.code === "CEILING_HEIGHT_NOT_SET"));
});

test("PA-2026-12-12-05: both faces of one wall export the pair id and the owner", () => {
  const j = project();
  const bath = j.room("Bath"), bed = j.room("Bedroom");
  j.line("wall_strip", bath, 0, 0, 2, 0, { bothFacesPair: "P1", cavityOwner: true });
  j.line("wall_strip", bed, 0, 0.1, 2, 0.1, { bothFacesPair: "P1" });
  j.line("wall_strip", bed, 3, 0, 5, 0);
  const e = exportFromProject(j.p);
  const lines = (name) => e.rooms.find((r) => r.name === name).wall_strip.lines;
  assert.deepEqual([lines("Bath")[0].both_faces_pair, lines("Bath")[0].cavity_owner], ["P1", true]);
  assert.deepEqual([lines("Bedroom")[0].both_faces_pair, lines("Bedroom")[0].cavity_owner], ["P1", false]);
  assert.ok(!("both_faces_pair" in lines("Bedroom")[1]), "an unpaired line carries no pair keys");
  assert.ok(!e.flags.some((f) => f.code.startsWith("WALL_PAIR")));
});

test("a pair on one line is WALL_PAIR_INCOMPLETE (ERROR); a pair with no owner is WALL_PAIR_NO_OWNER (FLAG)", () => {
  const a = project(); a.line("wall_strip", a.room("Bath"), 0, 0, 2, 0, { bothFacesPair: "P7" });
  assert.equal(exportFromProject(a.p).flags.find((f) => f.code === "WALL_PAIR_INCOMPLETE").severity, "ERROR");
  const b = project();
  b.line("wall_strip", b.room("Bath"), 0, 0, 2, 0, { bothFacesPair: "P8" });
  b.line("wall_strip", b.room("Bed"), 0, 0.1, 2, 0.1, { bothFacesPair: "P8" });
  assert.equal(exportFromProject(b.p).flags.find((f) => f.code === "WALL_PAIR_NO_OWNER").severity, "FLAG");
});

test("PA-2026-12-14-04: label tests read Encircle's sizes and lengths, never a bare number or a room name", () => {
  for (const t of ["2.91 m x 3.37 m", "291 mx3.37m", "250m x3.90m", "0.93 m x 1.92 m", "4.07mx4.00m"]) assert.ok(isDimLabel(t), t);
  for (const t of ["2.82 m", "282m", "1.35 m"]) assert.ok(isLengthLabel(t), t);
  for (const t of ["Kitchen", "4", "1st floor", "Bath", "25.91 m² face"]) assert.ok(!isDimLabel(t) && !isLengthLabel(t), t);
});

const word = (text, x0, y0, x1, y1) => ({ text, bbox: { x0, y0, x1, y1 } });

test("a room name on the same line as its size is kept; only the size is boxed", () => {
  const boxes = dimBoxesFromLines([
    { text: "Kitchen 2.91 m x 3.37 m", words: [word("Kitchen", 0, 0, 100, 20), word("2.91", 110, 0, 150, 20), word("m", 155, 0, 170, 20),
      word("x", 175, 0, 185, 20), word("3.37", 190, 0, 230, 20), word("m", 235, 0, 250, 20)] },
    { text: "Kitchen", words: [word("Kitchen", 0, 40, 100, 60)] },
    { text: "2.82 m", words: [word("2.82", 300, 0, 340, 20), word("m", 345, 0, 360, 20)] },
  ], { pad: 0 });
  assert.equal(boxes.length, 2);
  assert.deepEqual([boxes[0].x, boxes[0].y, boxes[0].w, boxes[0].h], [110, 0, 140, 20]);
  assert.equal(boxes[1].text, "2.82 m");
});

test("boxes found on a turned copy map back onto the plan", () => {
  // a 100 x 50 plan; a box at x 10..30, y 5..9 on the plan
  const W = 100, H = 50, orig = { x: 10, y: 5, w: 20, h: 4 };
  const cw = { x: H - (orig.y + orig.h), y: orig.x, w: orig.h, h: orig.w };    // turned clockwise
  const ccw = { x: orig.y, y: W - (orig.x + orig.w), w: orig.h, h: orig.w };   // turned anticlockwise
  for (const [b, rot] of [[cw, "cw"], [ccw, "ccw"]]) {
    const u = unrotateBox(b, rot, W, H);
    assert.deepEqual([u.x, u.y, u.w, u.h], [10, 5, 20, 4], rot);
  }
  assert.equal(dedupeBoxes([{ x: 0, y: 0, w: 10, h: 10 }, { x: 1, y: 1, w: 10, h: 10 }, { x: 50, y: 0, w: 5, h: 5 }]).length, 2);
});

test("the fill colour is the plan's background around the label, not the dark text", () => {
  const W = 20, H = 20, rgba = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) rgba.set([230, 240, 250, 255], i * 4);          // pale room fill
  for (let y = 8; y < 12; y++) for (let x = 5; x < 15; x++) rgba.set([0, 0, 0, 255], (y * W + x) * 4);   // text
  assert.deepEqual(ringColour(rgba, W, H, { x: 5, y: 8, w: 10, h: 4 }), [230, 240, 250]);
});
