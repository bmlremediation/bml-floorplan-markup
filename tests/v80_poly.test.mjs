// v8.0 — areas drawn point by point: {type: "poly", pts}. A closed many-sided shape, concave
// allowed, never self-crossing. The control: the SAME area drawn as a rect and as a 4-point shape
// must give the same numbers everywhere.
import test from "node:test";
import assert from "node:assert/strict";
import * as I from "../src/interact.js";
import { keepDrawnShape, unionAreaPx, unionPerimeterPx, polyAreaPx, polyPerimPx, areaPxOf, sidesPxOf, isArea } from "../src/quantities.js";
import { project } from "./fixtures.mjs";
import { exportFromProject } from "./harness.mjs";

const P = (...xy) => { const out = []; for (let i = 0; i < xy.length; i += 2) out.push({ x: xy[i], y: xy[i + 1] }); return out; };
const poly = (id, pts, extra = {}) => ({ id, type: "poly", cat: "floor_strip", room: 1, floorId: "f1", pts, ...extra });
const rect = (id, x, y, w, h, extra = {}) => ({ id, type: "rect", cat: "floor_strip", room: 1, floorId: "f1", x, y, w, h, ...extra });
const mkEnv = (shapes, selection = [], zoom = 1) => ({ shapes, markers: [], selection, zoom, liveShape: () => true, liveMarker: () => true, markerRadius: () => 10, newId: () => 999 });
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} vs ${b}`);
const ALT = { alt: true };
const L_SHAPE = P(0, 0, 400, 0, 400, 200, 200, 200, 200, 500, 0, 500);   // 400x200 + 200x300 = 140,000 px²
// click each point, as the canvas does
const place = (env, pts, mods = ALT) => { let d = I.polyBegin(env, { id: 7, cat: "floor_strip", room: 1, floorId: "f1" }, pts[0], mods), r = null; for (const p of pts.slice(1)) { r = I.polyClick(d, env, p, mods); if (r.done) return r; d = r.draft; } return { draft: d }; };

test("area, perimeter and the box a many-sided shape fits in", () => {
  assert.equal(polyAreaPx(L_SHAPE), 140000); assert.equal(polyAreaPx([...L_SHAPE].reverse()), 140000, "either winding");
  assert.equal(polyPerimPx(L_SHAPE), 1800);
  assert.deepEqual(sidesPxOf(poly(1, L_SHAPE)), [400, 500]);
  assert.equal(areaPxOf(rect(1, 0, 0, 30, 20)), 600); assert.equal(isArea(poly(1, L_SHAPE)), true); assert.equal(isArea({ type: "line" }), false);
  assert.equal(keepDrawnShape(poly(1, L_SHAPE), 1), true);
  assert.equal(keepDrawnShape(poly(1, P(0, 0, 10, 0)), 1), false, "two points are not a shape");
  assert.equal(keepDrawnShape(poly(1, P(0, 0, 10, 0, 20, 0)), 1), false, "nor are three in a line");
});

test("placing points: each click adds one, a click on the first point closes the shape", () => {
  const env = mkEnv([]);
  const r = place(env, [...L_SHAPE, { x: 3, y: 4 }]);   // the last click lands within the close radius of the first point
  assert.deepEqual(r.done.pts, L_SHAPE); assert.equal(r.done.type, "poly"); assert.equal(r.done.id, 7);
  // before three points there is nothing to close: a click near the start is just another point
  let d = I.polyBegin(env, { id: 1, cat: "floor_strip" }, { x: 0, y: 0 }, ALT);
  d = I.polyClick(d, env, { x: 100, y: 0 }, ALT).draft;
  assert.equal(I.polyHover(d, env, { x: 2, y: 2 }, ALT).closing, false);
  assert.equal(I.polyFinish(d), null, "Enter does nothing yet");
  d = I.polyClick(d, env, { x: 100, y: 100 }, ALT).draft;
  const h = I.polyHover(d, env, { x: 4, y: 3 }, ALT);
  assert.equal(h.closing, true); assert.deepEqual(h.at, { x: 0, y: 0 });
  assert.deepEqual(I.polyFinish(d).pts, P(0, 0, 100, 0, 100, 100), "Enter closes a triangle");
  // a second click on the last point also closes (a double-click)
  assert.deepEqual(I.polyClick(d, env, { x: 101, y: 100 }, ALT).done.pts, P(0, 0, 100, 0, 100, 100));
  // Backspace takes points back, then the draft is gone
  assert.equal(I.polyBack(d).shape.pts.length, 2); assert.equal(I.polyBack(I.polyBack(I.polyBack(d))), null);
});

test("an outline may never cross itself: the point is refused, while drawing and while editing", () => {
  const env = mkEnv([]);
  let d = I.polyBegin(env, { id: 1, cat: "floor_strip" }, { x: 0, y: 0 }, ALT);
  for (const p of P(200, 0, 200, 200)) d = I.polyClick(d, env, p, ALT).draft;
  const bad = { x: 100, y: -50 };   // the edge to here would cut the first edge
  assert.equal(I.polyHover(d, env, bad, ALT).ok, false);
  assert.equal(I.polyClick(d, env, bad, ALT).draft.shape.pts.length, 3, "not added");
  assert.equal(I.chainCrosses(P(0, 0, 100, 100, 100, 0, 0, 100), true), true, "a bow-tie");
  assert.equal(I.chainCrosses(L_SHAPE, true), false);
  // editing: drag one corner of a square across the opposite edge
  const sq = poly(1, P(0, 0, 100, 0, 100, 100, 0, 100)), e2 = mkEnv([sq], ["s:1"]);
  let g = I.beginSelect(e2, { x: 0, y: 0 }, ALT);
  assert.equal(g.type, "resize"); assert.equal(g.handle, "v0");
  let r = I.updateGesture(g, e2, { x: 50, y: 60 }, ALT); g = r.g;
  assert.deepEqual(r.shapes[0].pts[0], { x: 50, y: 60 }, "a dent is fine");
  r = I.updateGesture(g, e2, { x: 150, y: 50 }, ALT);
  assert.deepEqual(r.shapes[0].pts[0], { x: 50, y: 60 }, "past the far edge: stays at the last good place");
});

test("Shift keeps the next edge on 45 degrees; without it a point lines up with earlier points", () => {
  const env = mkEnv([]);
  let d = I.polyBegin(env, { id: 1, cat: "floor_strip" }, { x: 0, y: 0 }, {});
  assert.deepEqual(I.polyHover(d, env, { x: 300, y: 8 }, { shift: true }).at, { x: 300, y: 0 });
  d = I.polyClick(d, env, { x: 300, y: 0 }, ALT).draft;
  const h = I.polyHover(d, env, { x: 298, y: 200 }, {});   // within the snap of x = 300, the previous point
  assert.equal(h.at.x, 300); assert.ok(h.guides.some((g) => g.x === 300));
});

test("a many-sided shape is hit, selected, moved, turned, copied and pasted like any other", () => {
  const s = poly(1, L_SHAPE), env = mkEnv([s, rect(2, 250, 250, 50, 50)]);
  assert.equal(I.hitShape(s, { x: 100, y: 400 }, 1), true);
  assert.equal(I.hitShape(s, { x: 300, y: 350 }, 1), false, "in the notch of the L: inside its box, outside the shape");
  assert.deepEqual(I.hitAll(env, { x: 100, y: 100 }), ["s:1"]);
  assert.deepEqual(I.boundsOf(s), { x0: 0, y0: 0, x1: 400, y1: 500 });
  assert.deepEqual(I.handlesOf(s).map((h) => h.id), ["v0", "v1", "v2", "v3", "v4", "v5", "rot"]);
  assert.deepEqual(I.moveShape(s, 10, -5).pts[1], { x: 410, y: -5 });
  near(I.labelPoint(poly(1, P(0, 0, 100, 0, 100, 100, 0, 100))).x, 50);
  // turn a quarter with the rotate handle: same area, new box
  const h = I.handlesOf(s).find((x) => x.id === "rot"), c = I.centerOf(s);
  let g = I.beginSelect(mkEnv([s], ["s:1"]), { x: h.x, y: h.y }, {});
  const r = I.updateGesture(g, mkEnv([s], ["s:1"]), { x: c.x + 300, y: c.y }, { shift: true });
  near(polyAreaPx(r.shapes[0].pts), 140000, 1e-6);
  const b = I.boundsOf(r.shapes[0]); near(b.x1 - b.x0, 500, 1e-6); near(b.y1 - b.y0, 400, 1e-6);
  assert.deepEqual(I.parseClip(I.clipText([s], [])).shapes[0].pts, L_SHAPE);
  assert.equal(I.parseClip(I.clipText([poly(1, P(0, 0, 1, 1))], [])).shapes.length, 0);
});

test("netting: many-sided shapes union with each other and with rects, overlaps counted once", () => {
  near(unionAreaPx([{ pts: L_SHAPE }]), 140000); near(unionPerimeterPx([{ pts: L_SHAPE }]), 1800);
  // the L plus the rect that fills its notch = the whole 400 x 500 box, and the shared edges vanish
  const filled = [{ pts: L_SHAPE }, { x: 200, y: 200, w: 200, h: 300 }];
  near(unionAreaPx(filled), 200000, 1e-6); near(unionPerimeterPx(filled), 1800, 1e-6);
  // a rect overlapping the L by 100 x 200
  const over = [{ pts: L_SHAPE }, { x: 300, y: 0, w: 300, h: 200 }];
  near(unionAreaPx(over), 140000 + 60000 - 20000, 1e-6); near(unionPerimeterPx(over), 2200, 1e-6);
  // a hexagon inside a big rect adds nothing
  const hex = P(100, 50, 200, 50, 250, 150, 200, 250, 100, 250, 50, 150);
  near(unionAreaPx([{ x: 0, y: 0, w: 400, h: 400 }, { pts: hex }]), 160000, 1e-6);
  near(unionPerimeterPx([{ x: 0, y: 0, w: 400, h: 400 }, { pts: hex }]), 1600, 1e-6);
});

test("the control: every area drawn as a 4-point shape quantifies exactly as the same rect", () => {
  const build = (asPoly) => {
    const p = project(); const room = p.room("Garage");
    const add = (cat, x, y, w, h, extra = {}) => {
      if (!asPoly) return p.rect(cat, room, x, y, w, h, extra);
      p.p.shapes.push({ id: 900 + p.p.shapes.length, type: "poly", cat, room, floorId: "f1", pts: P(x, y, x + w, y, x + w, y + h, x, y + h).map((q) => ({ x: q.x * 100, y: q.y * 100 })), ...extra });
    };
    add("condition2", 1, 1, 6, 4); add("condition2", 7, 2, 3, 3); add("condition2", 2, 4, 2, 3);   // abutting and overlapping
    add("floor_strip", 2, 2, 2, 1.5, { floorCov: "carpet" }); add("cabinetry", 1, 1, 2, 0.6, { cabH: "0.9" });
    add("ceiling_strip", 3, 3, 2, 2, { insulation: true, insulationType: "batts" }); add("contingent", 5, 1, 1, 1);
    return exportFromProject(p.p);
  };
  // every NUMBER in the two exports must match; text workings and shape ids may differ
  const nums = (v, path = "", out = {}) => { if (typeof v === "number") out[path] = v; else if (v && typeof v === "object") for (const k of Object.keys(v)) { if (k !== "sides" && k !== "shape_ids") nums(v[k], `${path}.${k}`, out); } return out; };
  const a = nums(build(false)), b = nums(build(true));
  assert.ok(Object.keys(a).length > 30);
  assert.deepEqual(b, a);
  const row = build(true).rooms[0];
  assert.equal(row.floor_strip.shapes[0].sides, 4);
  assert.match(row.condition2.working, /4-sided 24 m²/);
});

test("an L-shaped Condition 2 room: one six-point shape equals the two rects it replaces", () => {
  const build = (asPoly) => {
    const p = project(); const room = p.room("Living");
    if (asPoly) p.p.shapes.push({ id: 950, type: "poly", cat: "condition2", room, floorId: "f1", pts: P(100, 100, 700, 100, 700, 300, 400, 300, 400, 600, 100, 600) });
    else { p.rect("condition2", room, 1, 1, 6, 2); p.rect("condition2", room, 1, 3, 3, 3); }
    return exportFromProject(p.p).rooms[0];
  };
  const a = build(false), b = build(true);
  assert.equal(b.condition2_m2, a.condition2_m2);
  assert.equal(b.condition2.footprint_m2 ?? null, a.condition2.footprint_m2 ?? null);
});

test("wall lines point by point: each pair of points is one ordinary line; the first point closes the room", () => {
  const env = mkEnv([]); let id = 500; const nid = () => id++;
  const wall = { id: 1, cat: "wall_strip", room: 1, floorId: "f1", hgt: "full", cornice: true };
  const run = (pts, end) => { let d = I.polyBegin(env, wall, pts[0], ALT, { chain: true }), r = null; for (const p of pts.slice(1)) { r = I.polyClick(d, env, p, ALT); if (r.done) return r; d = r.draft; } return end(d); };
  // five points, ended with Enter: four walls, left open
  const five = P(0, 0, 300, 0, 300, 200, 100, 200, 100, 400);
  let lines = I.chainToLines(run(five, (d) => ({ done: I.polyFinish(d) })).done, false, nid);
  assert.equal(lines.length, 4);
  assert.deepEqual(lines.map((l) => [l.x1, l.y1, l.x2, l.y2]), [[0, 0, 300, 0], [300, 0, 300, 200], [300, 200, 100, 200], [100, 200, 100, 400]]);
  assert.ok(lines.every((l) => l.type === "line" && l.cat === "wall_strip" && l.hgt === "full" && l.cornice === true && !("pts" in l)));
  assert.equal(new Set(lines.map((l) => l.id)).size, 4, "each wall has its own id");
  // clicking the first point adds the wall that closes the room
  const r = run([...P(0, 0, 300, 0, 300, 200, 0, 200), { x: 2, y: 3 }], () => null);
  assert.equal(r.closed, true);
  lines = I.chainToLines(r.done, r.closed, nid);
  assert.equal(lines.length, 4); assert.deepEqual([lines[3].x1, lines[3].y1, lines[3].x2, lines[3].y2], [0, 200, 0, 0]);
  // a chain may cross itself (walls are not an area), and two points are already one wall
  let d = I.polyBegin(env, wall, { x: 0, y: 0 }, ALT, { chain: true });
  for (const p of P(200, 0, 200, 200)) d = I.polyClick(d, env, p, ALT).draft;
  assert.equal(I.polyHover(d, env, { x: 100, y: -50 }, ALT).ok, true);
  let two = I.polyClick(I.polyBegin(env, wall, { x: 0, y: 0 }, ALT, { chain: true }), env, { x: 50, y: 0 }, ALT).draft;
  assert.equal(I.chainToLines(I.polyFinish(two), false, nid).length, 1);
  assert.equal(I.polyFinish(I.polyBegin(env, wall, { x: 0, y: 0 }, ALT, { chain: true })), null, "one point is no wall");
  // a double-click on the last point ends the run
  assert.equal(I.polyClick(two, env, { x: 51, y: 0 }, ALT).done.pts.length, 2);
});

test("walls placed point by point quantify exactly as the same walls dragged one at a time", () => {
  const build = (chained) => {
    const p = project(); const room = p.room("Bed 1");
    const segs = [[1, 1, 5, 1], [5, 1, 5, 4], [5, 4, 1, 4], [1, 4, 1, 1]];
    if (!chained) segs.forEach((s) => p.line("wall_strip", room, ...s, { hgt: "full" }));
    else {
      let id = 800;
      const shape = { cat: "wall_strip", room, floorId: "f1", hgt: "full", type: "poly", pts: P(100, 100, 500, 100, 500, 400, 100, 400) };
      p.p.shapes.push(...I.chainToLines(shape, true, () => id++));
    }
    return exportFromProject(p.p).rooms[0];
  };
  const a = build(false), b = build(true);
  assert.equal(a.wall_strip_m2, 33.6); assert.equal(b.wall_strip_m2, a.wall_strip_m2);
  assert.deepEqual(b.wall_strip, a.wall_strip);
});
