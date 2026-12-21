// v8.0 — turning a rect. `rot` is degrees clockwise about the rect's own centre; {x, y, w, h} stays
// the box before the turn, so width, length and area never change with the angle. What DOES need
// care is netting: the union area and perimeter of shapes that overlap or abut.
import test from "node:test";
import assert from "node:assert/strict";
import * as I from "../src/interact.js";
import { keepDrawnShape, unionAreaPx, unionPerimeterPx, uprightRects, polyUnion } from "../src/quantities.js";
import { project } from "./fixtures.mjs";
import { exportFromProject } from "./harness.mjs";

const rect = (id, x, y, w, h, extra = {}) => ({ id, type: "rect", cat: "floor_strip", room: 1, floorId: "f1", x, y, w, h, ...extra });
const mkEnv = (shapes, selection = [], zoom = 1) => ({ shapes, markers: [], selection, zoom, liveShape: () => true, liveMarker: () => true, markerRadius: () => 10, newId: () => 999 });
const drag = (env, a, pts, mods = {}) => {
  let g = I.beginSelect(env, a, mods), r = null;
  for (const p of pts) { r = I.updateGesture(g, env, p, mods); g = r.g; }
  return { g, live: r, end: I.endGesture(g, env, { keep: (s) => keepDrawnShape(s, env.zoom) }) };
};
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} vs ${b}`);
const rotHandle = (s) => I.handlesOf(s).find((h) => h.id === "rot");
// turn a whole drawing about the origin: centres move, every rect gains the angle
const turnAll = (rects, deg) => { const a = deg * Math.PI / 180; return rects.map((r) => { const cx = r.x + r.w / 2, cy = r.y + r.h / 2; const nx = cx * Math.cos(a) - cy * Math.sin(a), ny = cx * Math.sin(a) + cy * Math.cos(a); return { ...r, x: nx - r.w / 2, y: ny - r.h / 2, rot: ((r.rot || 0) + deg) % 360 }; }); };

test("the rotate handle stands above the top edge and turns the rect about its centre", () => {
  const s = rect(1, 100, 100, 200, 100);
  const h = rotHandle(s);
  assert.deepEqual([h.x, h.y, h.sx, h.sy], [200, 100 - I.ROT_HANDLE_PX, 200, 100]);
  // drag the handle round to the right of the centre: a quarter turn clockwise
  const r = drag(mkEnv([s], ["s:1"]), { x: h.x, y: h.y }, [{ x: 320, y: 150 }], { alt: true });
  const t = r.end.shapes[0];
  assert.equal(t.rot, 90); assert.equal(r.end.changed, true);
  assert.deepEqual([t.x, t.y, t.w, t.h], [100, 100, 200, 100], "the box itself never moves or changes size");
  assert.deepEqual(r.end.undo.shapes, [s], "one undo step back to the upright rect");
  const b = I.boundsOf(t);
  near(b.x0, 150); near(b.x1, 250); near(b.y0, 50); near(b.y1, 250);
});

test("Shift turns in 15 degree steps; without it a turn settles on square or on another shape's angle", () => {
  const s = rect(1, 0, 0, 200, 100), c = { x: 100, y: 50 }, h = rotHandle(s);
  const at = (deg) => ({ x: c.x + 300 * Math.sin(deg * Math.PI / 180), y: c.y - 300 * Math.cos(deg * Math.PI / 180) });
  const turn = (shapes, deg, mods) => drag(mkEnv(shapes, ["s:1"]), { x: h.x, y: h.y }, [at(deg)], mods).end.shapes[0].rot;
  assert.equal(turn([s], 37, { shift: true }), 30);
  assert.equal(turn([s], 37, { alt: true }), 37, "Alt: exactly where the pointer is");
  assert.equal(turn([s], 37, {}), 37);
  assert.equal(turn([s], 88.5, {}), 90, "within 3 degrees of square");
  assert.equal(turn([s], 358, {}), undefined, "back to upright: the rot key is gone, same data as never turned");
  const wing = rect(2, 500, 500, 80, 40, { rot: 22.5 });
  assert.equal(turn([s, wing], 24, {}), 22.5, "matches the turned shape already on the floor");
  assert.equal(turn([s, wing], 111, {}), 112.5, "or a quarter turn from it");
});

test("a turned rect is hit, resized and marquee-selected as drawn", () => {
  const s = rect(1, 100, 100, 200, 40, { rot: 90 });   // now a tall bar: x 180..220, y 20..220
  assert.equal(I.hitShape(s, { x: 200, y: 30 }, 1), true);
  assert.equal(I.hitShape(s, { x: 110, y: 120 }, 1), false, "inside the un-turned box, outside the bar as drawn");
  // its "e" handle now sits at the bottom; pulling it down 50 lengthens the bar and the top end stays put
  const e = I.handlesOf(s).find((h) => h.id === "e");
  near(e.x, 200); near(e.y, 220);
  const r = I.resizeRect(s, "e", { x: 200, y: 270 });
  near(r.w, 250); near(r.h, 40); assert.equal(r.rot, 90);
  const top = I.handlesOf(r).find((h) => h.id === "w"); near(top.x, 200); near(top.y, 20);
  assert.equal(I.handleCursor("e", 90), "ns-resize"); assert.equal(I.handleCursor("e", 0), "ew-resize"); assert.equal(I.handleCursor("nw", 45), "ns-resize");
  // marquee: must enclose the bar as drawn
  const env = mkEnv([s]);
  assert.deepEqual(drag(env, { x: 170, y: 10 }, [{ x: 230, y: 230 }]).end.selection, ["s:1"]);
  assert.deepEqual(drag(env, { x: 90, y: 90 }, [{ x: 310, y: 150 }]).end.selection, []);
});

test("copies and the clipboard keep the angle", () => {
  const s = rect(1, 0, 0, 10, 10, { rot: 30 });
  assert.equal(I.cloneItems([s], [], () => 5).shapes[0].rot, 30);
  assert.equal(I.parseClip(I.clipText([s], [])).shapes[0].rot, 30);
  assert.equal(I.parseClip(I.clipText([{ ...s, rot: "x" }], [])).shapes.length, 0);
});

test("union maths: upright rects are untouched, and a drawing turned as a whole nets exactly as it did upright", () => {
  const L = [{ x: 0, y: 0, w: 400, h: 300 }, { x: 400, y: 100, w: 200, h: 200 }, { x: 100, y: 200, w: 100, h: 250 }];   // abutting, and overlapping
  assert.equal(uprightRects(L), L, "no rect turned: the very same array goes on to the union");
  const A = unionAreaPx(L), P = unionPerimeterPx(L);
  for (const deg of [30, 90, 137.25, 270]) {
    const T = turnAll(L, deg);
    near(unionAreaPx(T), A, 1e-6 * A); near(unionPerimeterPx(T), P, 1e-6 * P);
  }
  // quarter turns of single rects inside an otherwise upright group are still one frame
  const mixed = [{ x: 0, y: 0, w: 100, h: 100 }, { x: 80, y: 0, w: 40, h: 100, rot: 90 }];   // the bar as drawn: x 50..150, y 30..70
  near(unionAreaPx(mixed), 100 * 100 + 50 * 40);
  near(unionPerimeterPx(mixed), 400 + 2 * 50);
  near(unionAreaPx([{ x: 5, y: 5, w: 30, h: 20, rot: 17 }]), 600); near(unionPerimeterPx([{ x: 5, y: 5, w: 30, h: 20, rot: 17 }]), 100);
});

test("union maths: shapes at different angles are netted from their real outlines", () => {
  assert.equal(uprightRects([{ x: 0, y: 0, w: 1, h: 1 }, { x: 0, y: 0, w: 1, h: 1, rot: 45 }]), null);
  // a square and the same square turned 45 degrees: the eight-point star
  const a = 200, star = [{ x: 0, y: 0, w: a, h: a }, { x: 0, y: 0, w: a, h: a, rot: 45 }];
  near(unionAreaPx(star), a * a * (4 - 2 * Math.SQRT2), 1e-6);
  near(unionPerimeterPx(star), 8 * a * (2 - Math.SQRT2), 1e-6);
  // far apart: plain sums
  const apart = [{ x: 0, y: 0, w: 100, h: 50 }, { x: 1000, y: 1000, w: 60, h: 40, rot: 30 }];
  near(unionAreaPx(apart), 5000 + 2400, 1e-6); near(unionPerimeterPx(apart), 300 + 200, 1e-6);
  // one wholly inside another: only the outer counts
  const nested = [{ x: 0, y: 0, w: 400, h: 400 }, { x: 150, y: 150, w: 100, h: 50, rot: 30 }];
  near(unionAreaPx(nested), 160000, 1e-6); near(unionPerimeterPx(nested), 1600, 1e-6);
  // three at three angles, checked against a fine grid count
  const three = [{ x: 0, y: 0, w: 300, h: 200 }, { x: 200, y: 100, w: 250, h: 120, rot: 30 }, { x: 100, y: -50, w: 80, h: 300, rot: 70 }];
  const inR = (r, px, py) => { const q = I.toLocal({ ...r, type: "rect" }, { x: px, y: py }); return q.x > r.x && q.x < r.x + r.w && q.y > r.y && q.y < r.y + r.h; };
  let cells = 0; const step = 0.5;
  for (let x = -200; x < 700; x += step) for (let y = -200; y < 500; y += step) if (three.some((r) => inR(r, x + step / 2, y + step / 2))) cells++;
  near(polyUnion(three).area, cells * step * step, 60);
});

test("a Condition 2 room turned as a whole quantifies exactly as it did upright", () => {
  const build = (deg) => {
    const p = project(); const room = p.room("Garage");
    p.rect("condition2", room, 1, 1, 6, 4); p.rect("condition2", room, 7, 2, 3, 3); p.rect("floor_strip", room, 2, 2, 2, 1.5, { floorCov: "carpet" });
    if (deg) { const ids = new Set(p.p.shapes.map((s) => s.id)); const t = turnAll(p.p.shapes, deg); p.p.shapes = t.filter((s) => ids.has(s.id)); }
    return exportFromProject(p.p).rooms[0];
  };
  const up = build(0);
  for (const deg of [30, 45, 90]) assert.deepEqual(build(deg), up, `turned ${deg}`);
});
