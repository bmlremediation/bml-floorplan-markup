// v8.0 — Slides-style editing. The interaction module is pure, so every gesture is driven here
// exactly as the canvas drives it: begin, update per pointer move, end.
import test from "node:test";
import assert from "node:assert/strict";
import * as I from "../src/interact.js";
import { keepDrawnShape } from "../src/quantities.js";
import { project } from "./fixtures.mjs";
import { exportFromProject } from "./harness.mjs";

const rect = (id, x, y, w, h, extra = {}) => ({ id, type: "rect", cat: "floor_strip", room: 1, floorId: "f1", x, y, w, h, ...extra });
const line = (id, x1, y1, x2, y2, extra = {}) => ({ id, type: "line", cat: "wall_strip", room: 1, floorId: "f1", x1, y1, x2, y2, ...extra });
const marker = (id, x, y) => ({ id, kind: "afd", room: 1, floorId: "f1", x, y });
let nextId = 1000;
const mkEnv = (shapes, markers = [], selection = [], zoom = 1) => ({
  shapes, markers, selection, zoom, liveShape: () => true, liveMarker: () => true, markerRadius: () => 10, newId: () => nextId++,
});
// one whole drag: press at a, move through each of pts, release
const drag = (env, a, pts, mods = {}, begin = I.beginSelect) => {
  let g = begin(env, a, mods), r = null;
  for (const p of pts) { r = I.updateGesture(g, env, p, mods); g = r.g; }
  return { g, live: r, end: I.endGesture(g, env, { keep: (s) => keepDrawnShape(s, env.zoom) }) };
};
const ALT = { alt: true };

test("a click selects the smallest rect under the pointer, and a second click steps down", () => {
  const shapes = [rect(1, 0, 0, 500, 500, { cat: "condition2" }), rect(2, 100, 100, 50, 50), line(3, 90, 125, 200, 125)];
  let env = mkEnv(shapes);
  assert.deepEqual(I.hitAll(env, { x: 125, y: 125 }), ["s:3", "s:2", "s:1"], "line, then small rect, then the zone");
  let r = drag(env, { x: 120, y: 140 }, []);
  assert.deepEqual(r.end.selection, ["s:2"]);
  assert.equal(r.end.changed, false, "a click is never an undo step");
  r = drag(mkEnv(shapes, [], ["s:2"]), { x: 120, y: 140 }, []);
  assert.deepEqual(r.end.selection, ["s:1"], "second click reaches the zone underneath");
  r = drag(mkEnv(shapes, [], ["s:1"]), { x: 120, y: 140 }, []);
  assert.deepEqual(r.end.selection, ["s:2"], "and wraps back");
});

test("dragging the selected shape moves IT, not the one beneath (the v7 click-cycle grabbed the wrong shape)", () => {
  const shapes = [rect(1, 0, 0, 500, 500), rect(2, 100, 100, 50, 50)];
  const r = drag(mkEnv(shapes, [], ["s:1"]), { x: 120, y: 120 }, [{ x: 150, y: 160 }], ALT);
  assert.deepEqual(r.end.selection, ["s:1"]);
  assert.deepEqual([r.end.shapes[0].x, r.end.shapes[0].y], [30, 40]);
  assert.deepEqual([r.end.shapes[1].x, r.end.shapes[1].y], [100, 100]);
  assert.equal(r.end.changed, true);
  assert.equal(r.end.undo.shapes, shapes, "undo restores the arrays held at the press");
});

test("a press that travels under 3 screen px is a click, not a move", () => {
  const shapes = [rect(1, 0, 0, 100, 100)];
  const r = drag(mkEnv(shapes), { x: 50, y: 50 }, [{ x: 52, y: 51 }]);
  assert.equal(r.end.changed, false);
  assert.equal(r.end.shapes, shapes);
  const zoomed = drag(mkEnv(shapes, [], [], 4), { x: 50, y: 50 }, [{ x: 52, y: 51 }], ALT);
  assert.equal(zoomed.end.changed, true, "2 plan px at 400% is 8 screen px: a real drag");
});

test("Shift-click adds and removes; a plain click on one of several keeps only that one", () => {
  const shapes = [rect(1, 0, 0, 50, 50), rect(2, 200, 0, 50, 50)], mk = [marker(9, 400, 400)];
  let r = drag(mkEnv(shapes, mk, ["s:1"]), { x: 220, y: 20 }, [], { shift: true });
  assert.deepEqual(r.end.selection, ["s:1", "s:2"]);
  r = drag(mkEnv(shapes, mk, ["s:1", "s:2"]), { x: 400, y: 400 }, [], { shift: true });
  assert.deepEqual(r.end.selection, ["s:1", "s:2", "m:9"], "markers join the same selection");
  r = drag(mkEnv(shapes, mk, ["s:1", "s:2"]), { x: 20, y: 20 }, [], { shift: true });
  assert.deepEqual(r.end.selection, ["s:2"]);
  r = drag(mkEnv(shapes, mk, ["s:1", "s:2"]), { x: 20, y: 20 }, []);
  assert.deepEqual(r.end.selection, ["s:1"]);
});

test("several selected items move together, shapes and markers", () => {
  const shapes = [rect(1, 0, 0, 50, 50), line(2, 200, 0, 300, 0), rect(3, 600, 600, 10, 10)], mk = [marker(9, 400, 400)];
  const r = drag(mkEnv(shapes, mk, ["s:1", "s:2", "m:9"]), { x: 20, y: 20 }, [{ x: 30, y: 45 }], ALT);
  assert.deepEqual([r.end.shapes[0].x, r.end.shapes[0].y], [10, 25]);
  assert.deepEqual([r.end.shapes[1].x1, r.end.shapes[1].y1, r.end.shapes[1].x2, r.end.shapes[1].y2], [210, 25, 310, 25]);
  assert.deepEqual([r.end.markers[0].x, r.end.markers[0].y], [410, 425]);
  assert.equal(r.end.shapes[2], shapes[2], "the unselected shape is the same object");
});

test("Shift keeps a move on one axis", () => {
  const r = drag(mkEnv([rect(1, 0, 0, 50, 50)]), { x: 20, y: 20 }, [{ x: 80, y: 31 }], { shift: true, alt: true });
  assert.deepEqual([r.end.shapes[0].x, r.end.shapes[0].y], [60, 0]);
});

test("Ctrl-drag leaves the original and moves a copy with a new id and no wall pairing", () => {
  const shapes = [line(1, 0, 0, 100, 0, { bothFacesPair: "W1-2", cavityOwner: true, hgt: 1.2 })];
  const r = drag(mkEnv(shapes, [], ["s:1"]), { x: 50, y: 0 }, [{ x: 50, y: 40 }], { ctrl: true, alt: true });
  assert.equal(r.end.shapes.length, 2);
  assert.equal(r.end.shapes[0], shapes[0]);
  const c = r.end.shapes[1];
  assert.ok(c.id >= 1000 && c.id !== 1);
  assert.deepEqual([c.y1, c.y2, c.hgt], [40, 40, 1.2]);
  assert.equal("bothFacesPair" in c, false); assert.equal("cavityOwner" in c, false);
  assert.deepEqual(r.end.selection, [`s:${c.id}`]);
});

test("a rect has eight handles; each resizes its own edges and may flip", () => {
  const s = rect(1, 100, 100, 200, 100);
  assert.deepEqual(I.handlesOf(s).map((h) => h.id), ["nw", "n", "ne", "e", "se", "s", "sw", "w", "rot"]);
  assert.deepEqual(I.handlesOf(rect(2, 0, 0, 20, 100)).map((h) => h.id), ["nw", "ne", "e", "se", "sw", "w", "rot"], "too narrow for top and bottom edge handles");
  const at = (h, pt, keep) => { const r = I.resizeRect(s, h, pt, keep); return [r.x, r.y, r.w, r.h]; };
  assert.deepEqual(at("e", { x: 350, y: 999 }), [100, 100, 250, 100], "an edge handle ignores the other axis");
  assert.deepEqual(at("n", { x: 999, y: 50 }), [100, 50, 200, 150]);
  assert.deepEqual(at("nw", { x: 50, y: 80 }), [50, 80, 250, 120]);
  assert.deepEqual(at("e", { x: 40, y: 0 }), [40, 100, 60, 100], "dragged past the far edge: still a positive rect");
  assert.deepEqual(at("se", { x: 500, y: 120 }, true), [100, 100, 400, 200], "Shift on a corner keeps 2:1");
});

test("resize through the gesture: handle wins over move, and it is one undo step", () => {
  const shapes = [rect(1, 100, 100, 200, 100)];
  const env = mkEnv(shapes, [], ["s:1"]);
  assert.equal(I.hoverCursor(env, { x: 300, y: 150 }), "ew-resize");
  assert.equal(I.hoverCursor(env, { x: 200, y: 150 }), "move");
  assert.equal(I.hoverCursor(env, { x: 900, y: 900 }), "default");
  const r = drag(env, { x: 300, y: 150 }, [{ x: 320, y: 150 }, { x: 360, y: 170 }], ALT);
  assert.deepEqual([r.end.shapes[0].x, r.end.shapes[0].w, r.end.shapes[0].h], [100, 260, 100]);
  assert.equal(r.end.changed, true);
});

test("a line resizes by either end; Shift locks to 45 degrees with exact horizontals", () => {
  const shapes = [line(1, 100, 100, 300, 100)];
  let r = drag(mkEnv(shapes, [], ["s:1"]), { x: 300, y: 100 }, [{ x: 400, y: 103.7 }], { shift: true, alt: true });
  assert.deepEqual([r.end.shapes[0].x1, r.end.shapes[0].y1, r.end.shapes[0].x2, r.end.shapes[0].y2], [100, 100, 400, 100]);
  r = drag(mkEnv(shapes, [], ["s:1"]), { x: 100, y: 100 }, [{ x: 290, y: 20 }], { shift: true, alt: true });
  assert.deepEqual([r.end.shapes[0].x1, r.end.shapes[0].y1], [300, 20], "p1 swings vertical about p2");
  r = drag(mkEnv(shapes, [], ["s:1"]), { x: 100, y: 100 }, [{ x: 95, y: 20 }], { shift: true, alt: true });
  assert.deepEqual([r.end.shapes[0].x1, r.end.shapes[0].y1], [95, 100], "still nearer horizontal: stays level");
  assert.deepEqual(I.constrainAngle({ x: 0, y: 0 }, { x: 100, y: 90 }), { x: 95, y: 95 });
});

test("moving snaps an edge onto a nearby edge and reports the guide; Alt turns it off", () => {
  const shapes = [rect(1, 0, 0, 100, 100), rect(2, 300, 0, 100, 100)];
  let r = drag(mkEnv(shapes, [], ["s:1"]), { x: 50, y: 50 }, [{ x: 246, y: 50 }]);
  assert.equal(r.end.shapes[0].x, 200, "right edge lands on the other rect's left edge at 300");
  assert.deepEqual(r.live.guides.filter((gd) => "x" in gd), [{ x: 300 }]);
  r = drag(mkEnv(shapes, [], ["s:1"]), { x: 50, y: 50 }, [{ x: 246, y: 50 }], ALT);
  assert.equal(r.end.shapes[0].x, 196);
  r = drag(mkEnv(shapes, [], ["s:1"], 4), { x: 50, y: 50 }, [{ x: 246, y: 50 }]);
  assert.equal(r.end.shapes[0].x, 196, "at 400% the 6 screen px reach is 1.5 plan px: no snap from 4 px away");
});

test("drawing: a rect from a drag, a line snapped to a room edge, a click draws nothing", () => {
  const zone = rect(1, 100, 100, 400, 300, { cat: "condition2" });
  let env = mkEnv([zone]);
  let r = drag(env, { x: 600, y: 600 }, [{ x: 700, y: 660 }], ALT, (e, p, m) => I.beginDraw(e, rect(50, 0, 0, 0, 0), p, m));
  assert.deepEqual([r.end.shapes[1].x, r.end.shapes[1].y, r.end.shapes[1].w, r.end.shapes[1].h], [600, 600, 100, 60]);
  assert.deepEqual(r.end.selection, ["s:50"]);
  assert.equal(r.end.undo.shapes.length, 1, "undo removes the drawn shape");
  // a wall line started 3 px off the zone's corner and ended 4 px off its edge
  r = drag(env, { x: 103, y: 98 }, [{ x: 497, y: 104 }], {}, (e, p, m) => I.beginDraw(e, line(51, 0, 0, 0, 0), p, m));
  assert.deepEqual([r.end.shapes[1].x1, r.end.shapes[1].y1, r.end.shapes[1].x2, r.end.shapes[1].y2], [100, 100, 500, 100]);
  r = drag(env, { x: 700, y: 700 }, [], ALT, (e, p, m) => I.beginDraw(e, rect(52, 0, 0, 0, 0), p, m));
  assert.equal(r.end.changed, false); assert.equal(r.end.clicked, true);
  assert.equal(r.end.shapes, env.shapes, "nothing was added");
  r = drag(env, { x: 600, y: 600 }, [{ x: 650, y: 700 }], { shift: true, alt: true }, (e, p, m) => I.beginDraw(e, rect(53, 0, 0, 0, 0), p, m));
  assert.deepEqual([r.end.shapes[1].w, r.end.shapes[1].h], [100, 100], "Shift draws a square");
});

test("placing a marker selects it and is an undo step even without a drag", () => {
  const env = mkEnv([], [marker(1, 0, 0)]);
  const g = I.beginPlace(env, { id: 60, kind: "afd", room: 1, floorId: "f1" }, { x: 250, y: 250 });
  const end = I.endGesture(g, env);
  assert.equal(end.changed, true);
  assert.deepEqual(end.markers.map((m) => [m.id, m.x, m.y]), [[1, 0, 0], [60, 250, 250]]);
  assert.deepEqual(end.selection, ["m:60"]);
  assert.equal(end.undo.markers.length, 1);
});

test("a box drawn on empty plan selects what it fully encloses; Shift adds to what was selected", () => {
  const shapes = [rect(1, 0, 0, 1000, 1000, { cat: "condition2" }), rect(2, 600, 600, 50, 50), line(3, 700, 700, 760, 700), rect(4, 2000, 0, 10, 10)];
  const env = { ...mkEnv(shapes, [marker(9, 650, 720)], ["s:4"]), liveShape: (s) => s.id !== 1 };   // the zone is hidden
  let r = drag(env, { x: 580, y: 580 }, [{ x: 800, y: 800 }]);
  assert.deepEqual(r.end.selection, ["s:2", "s:3", "m:9"]);
  assert.deepEqual(r.live.marquee, { x0: 580, y0: 580, x1: 800, y1: 800 });
  assert.equal(r.end.changed, false);
  r = drag(env, { x: 580, y: 580 }, [{ x: 720, y: 800 }], { shift: true });
  assert.deepEqual(r.end.selection, ["s:4", "s:2", "m:9"], "the line pokes out of the box, so it stays out");
  r = drag(env, { x: 1500, y: 1500 }, []);
  assert.deepEqual(r.end.selection, [], "a click on empty plan clears the selection");
});

test("hidden shapes cannot be hit", () => {
  const env = { ...mkEnv([rect(1, 0, 0, 100, 100)]), liveShape: () => false };
  assert.deepEqual(I.hitAll(env, { x: 50, y: 50 }), []);
});

test("Esc mid-drag puts everything back", () => {
  const shapes = [rect(1, 0, 0, 100, 100)];
  const env = mkEnv(shapes, [], ["s:1"]);
  let g = I.beginSelect(env, { x: 50, y: 50 });
  g = I.updateGesture(g, env, { x: 90, y: 90 }, { ctrl: true }).g;   // a Ctrl-drag copy in flight
  const back = I.cancelGesture(g, env.selection);
  assert.equal(back.shapes, shapes); assert.deepEqual(back.selection, ["s:1"]);
});

test("undo and redo are symmetric, and rooms ride only on entries that changed rooms", () => {
  const A = { shapes: ["a"], markers: [] }, B = { shapes: ["b"], markers: [] }, C = { shapes: ["c"], markers: [] };
  let h = I.histPush(I.histPush(I.emptyHistory, A), B);            // state is now C
  let u = I.histUndo(h, { ...C, rooms: ["r2"] });
  assert.equal(u.restore, B); assert.equal("rooms" in u.history.future[0], false, "a shape edit never snapshots rooms");
  h = u.history;
  const rd = I.histRedo(h, { ...B, rooms: ["r2"] });
  assert.deepEqual(rd.restore.shapes, ["c"]);
  assert.equal(I.histRedo(rd.history, C), null);
  assert.equal(I.histPush(h, C).future.length, 0, "a new edit clears redo");
  // a room delete carries rooms both ways
  const withRooms = I.histPush(I.emptyHistory, { ...A, rooms: ["r1"] });
  u = I.histUndo(withRooms, { ...B, rooms: [] });
  assert.deepEqual(u.restore.rooms, ["r1"]); assert.deepEqual(u.history.future[0].rooms, []);
  assert.equal(I.histUndo(I.emptyHistory, A), null);
  let big = I.emptyHistory; for (let i = 0; i < 250; i++) big = I.histPush(big, A);
  assert.equal(big.past.length, I.HISTORY_MAX);
});

test("the clipboard text round-trips shapes and markers and rejects anything else", () => {
  const t = I.clipText([rect(1, 1, 2, 3, 4)], [marker(2, 5, 6)]);
  const back = I.parseClip(t);
  assert.equal(back.shapes[0].w, 3); assert.equal(back.markers[0].kind, "afd");
  assert.equal(I.parseClip("hello"), null);
  assert.equal(I.parseClip(I.CLIP_PREFIX + "{not json"), null);
  assert.deepEqual(I.parseClip(I.CLIP_PREFIX + JSON.stringify({ shapes: [{ type: "rect", cat: "x", x: "NaN" }], markers: [{}] })), { shapes: [], markers: [] });
});

test("wheel: plain scrolls, Shift scrolls sideways, Ctrl or a pinch zooms about the pointer", () => {
  assert.deepEqual(I.wheelAction({ deltaX: 0, deltaY: 100, deltaMode: 0 }), { type: "pan", dx: -0, dy: -100 });
  assert.deepEqual(I.wheelAction({ deltaX: 0, deltaY: 100, deltaMode: 0, shiftKey: true }), { type: "pan", dx: -100, dy: 0 });
  assert.deepEqual(I.wheelAction({ deltaX: 0, deltaY: 3, deltaMode: 1 }), { type: "pan", dx: -0, dy: -48 }, "Firefox line units");
  const zin = I.wheelAction({ deltaX: 0, deltaY: -100, deltaMode: 0, ctrlKey: true });
  assert.equal(zin.type, "zoom"); assert.ok(zin.factor > 1.1 && zin.factor < 1.25);
  const pinch = I.wheelAction({ deltaX: 0, deltaY: 2, deltaMode: 0, ctrlKey: true });
  assert.ok(pinch.factor < 1 && pinch.factor > 0.97);
  assert.equal(I.wheelAction({ deltaX: 0, deltaY: -100, deltaMode: 0 }, true).factor, 1.12, "the wheel-zooms switch");
  const v = I.zoomAt({ zoom: 1, pan: { x: 0, y: 0 } }, 200, 100, 2);
  assert.deepEqual(v, { zoom: 2, pan: { x: -200, y: -100 } }, "the plan point under (200,100) is still under it");
  assert.equal(I.zoomAt({ zoom: 1, pan: { x: 0, y: 0 } }, 0, 0, 99).zoom, I.ZOOM_MAX);
});

test("geometry edited by gestures quantifies exactly like the same geometry typed in", () => {
  // draw a 4 x 3 m floor strip by gesture at 0.01 m/px, then stretch it to 5 x 3 m
  const p = project(); const room = p.room("Bed 1");
  let env = mkEnv([]);
  let r = drag(env, { x: 100, y: 100 }, [{ x: 500, y: 400 }], ALT, (e, pt, m) => I.beginDraw(e, { id: 50, type: "rect", cat: "floor_strip", room, floorId: "f1", floorCov: "carpet" }, pt, m));
  env = mkEnv(r.end.shapes, [], r.end.selection);
  r = drag(env, { x: 500, y: 250 }, [{ x: 600, y: 250 }], ALT);
  p.p.shapes.push(...r.end.shapes);
  const typed = project(); const room2 = typed.room("Bed 1"); typed.rect("floor_strip", room2, 1, 1, 5, 3, { floorCov: "carpet" });
  const a = exportFromProject(p.p).rooms[0], b = exportFromProject(typed.p).rooms[0];
  assert.equal(a.floor_strip_m2, 15); assert.equal(a.floor_strip_m2, b.floor_strip_m2);
});

test("a new line started near a sloping line's end lands on that end, not on its bounding-box corner", () => {
  const sloped = line(1, 100, 100, 400, 112);
  const r = drag(mkEnv([sloped]), { x: 403, y: 107 }, [{ x: 403, y: 300 }], {}, (e, p, m) => I.beginDraw(e, line(51, 0, 0, 0, 0), p, m));
  assert.deepEqual([r.end.shapes[1].x1, r.end.shapes[1].y1], [400, 112]);
  assert.deepEqual([r.end.shapes[1].x2, r.end.shapes[1].y2], [400, 300], "the far end lines up with x = 400 on its own axis");
});
