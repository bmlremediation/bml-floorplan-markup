// v8.0 — canvas interaction, modelled on Google Slides / PowerPoint: select, multi-select, marquee,
// move, resize, draw, snap, copy and undo / redo. Pure (no React, no DOM), so node tests reach all
// of it. It never changes what a shape IS: rects stay {x, y, w, h}, lines stay {x1, y1, x2, y2},
// markers stay {x, y}; quantities.js reads exactly the data it always has. The one addition is a
// rect's optional `rot` (degrees clockwise about its own centre): {x, y, w, h} is still the box
// BEFORE the turn, so its width, length and area read the same at any angle. A rect that was never
// turned has no `rot` key at all.
//
// v8.0 — an area can also be drawn point by point: {type: "poly", pts: [{x, y}, ...]}, a closed
// many-sided shape whose last point joins back to its first. Its outline may never cross itself.
//
// A gesture is one press-drag-release. begin*() returns it, updateGesture() is called on every
// pointer move and endGesture() on release. Each returns the WHOLE next state computed from the
// arrays held at the press (`g.base`), never from the previous move, so a dropped or repeated move
// event cannot drift the geometry.

export const DRAG_PX = 3;          // screen px a press must travel before it becomes a drag
export const SNAP_PX = 6;          // screen px within which an edge or end snaps
export const ROT_STEP = 15;        // degrees: Shift while turning a shape
export const ROT_SNAP_DEG = 3;     // degrees within which a turn settles on square or on another shape's angle
export const HANDLE_PX = 7;        // screen px radius of a resize handle's hit area
export const HISTORY_MAX = 100;
export const WHEEL_ZOOMS = false;  // false = Slides: wheel scrolls, Ctrl + wheel / pinch zooms. true = wheel zooms.
export const ZOOM_MIN = 0.05, ZOOM_MAX = 8;

// ---------- selection: an array of keys, "s:<shape id>" or "m:<marker id>" ----------
export const sKey = (id) => `s:${id}`;
export const mKey = (id) => `m:${id}`;
export const idsOf = (sel, kind) => sel.filter((k) => k[0] === kind).map((k) => Number(k.slice(2)));
export const onlyShapeId = (sel) => (sel.length === 1 && sel[0][0] === "s" ? Number(sel[0].slice(2)) : null);
export const onlyMarkerId = (sel) => (sel.length === 1 && sel[0][0] === "m" ? Number(sel[0].slice(2)) : null);

// ---------- geometry ----------
export const rotOf = (s) => (s.type === "rect" && Number.isFinite(s.rot) ? s.rot : 0);
const ptsBox = (pts) => { const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y); return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }; };
export const centerOf = (s) => {
  if (s.type === "poly") { const b = ptsBox(s.pts); return { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 }; }
  return s.type === "rect" ? { x: s.x + s.w / 2, y: s.y + s.h / 2 } : { x: (s.x1 + s.x2) / 2, y: (s.y1 + s.y2) / 2 };
};
export const polyArea = (pts) => Math.abs(pts.reduce((a, p, i) => { const q = pts[(i + 1) % pts.length]; return a + p.x * q.y - q.x * p.y; }, 0)) / 2;
export const inPoly = (pts, p) => { let c = false; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; if ((a.y > p.y) !== (b.y > p.y) && p.x < a.x + (p.y - a.y) / (b.y - a.y) * (b.x - a.x)) c = !c; } return c; };
// where a shape's label sits: the middle of a rect or line; for a many-sided shape the centre of its
// AREA, which stays inside it far more often than the middle of the box around it
export const labelPoint = (s) => {
  if (s.type !== "poly") return centerOf(s);
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < s.pts.length; i++) { const p = s.pts[i], q = s.pts[(i + 1) % s.pts.length], k = p.x * q.y - q.x * p.y; a += k; cx += (p.x + q.x) * k; cy += (p.y + q.y) * k; }
  return a ? { x: cx / (3 * a), y: cy / (3 * a) } : centerOf(s);
};
// does a run of points cross itself? `closed` adds the edge from the last point back to the first
export const chainCrosses = (pts, closed) => {
  const n = pts.length, m = closed ? n : n - 1;
  const o = (a, b, c) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
  for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) {
    if (j === i + 1 || (closed && i === 0 && j === m - 1)) continue;   // neighbours share a point
    const a = pts[i], b = pts[(i + 1) % n], c = pts[j], d = pts[(j + 1) % n];
    if (o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0) return true;
  }
  return false;
};
const turn = (p, c, deg) => {
  if (!deg) return p;
  const a = deg * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a), dx = p.x - c.x, dy = p.y - c.y;
  return { x: c.x + dx * cs - dy * sn, y: c.y + dx * sn + dy * cs };
};
// a point on screen, seen from the rect's own un-turned frame (and back)
export const toLocal = (s, p) => turn(p, centerOf(s), -rotOf(s));
export const toWorld = (s, p) => turn(p, centerOf(s), rotOf(s));
// the four corners as drawn: nw, ne, se, sw of the un-turned box, turned
export const cornersOf = (s) => [[s.x, s.y], [s.x + s.w, s.y], [s.x + s.w, s.y + s.h], [s.x, s.y + s.h]].map(([x, y]) => toWorld(s, { x, y }));
const boxOf = (s) => ({ x0: s.x, y0: s.y, x1: s.x + s.w, y1: s.y + s.h });
// the upright box that encloses the shape as drawn (marquee, move-snapping)
export const boundsOf = (s) => {
  if (s.type === "poly") return ptsBox(s.pts);
  if (s.type !== "rect") return { x0: Math.min(s.x1, s.x2), y0: Math.min(s.y1, s.y2), x1: Math.max(s.x1, s.x2), y1: Math.max(s.y1, s.y2) };
  if (!rotOf(s)) return boxOf(s);
  const c = cornersOf(s), xs = c.map((p) => p.x), ys = c.map((p) => p.y);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
};
// 0 <= rot < 360, two decimals; a rect back at 0 loses the key, so it is the same data as one never turned
export const withRot = (s, deg) => {
  const r = Math.round((((deg % 360) + 360) % 360) * 100) / 100 % 360;
  const { rot: _rot, ...rest } = s;
  return r ? { ...rest, rot: r } : rest;
};
export const moveShape = (s, dx, dy) => s.type === "poly" ? { ...s, pts: s.pts.map((p) => ({ x: p.x + dx, y: p.y + dy })) } : s.type === "rect"
  ? { ...s, x: s.x + dx, y: s.y + dy }
  : { ...s, x1: s.x1 + dx, y1: s.y1 + dy, x2: s.x2 + dx, y2: s.y2 + dy };
const rectFrom = (s, ax, ay, bx, by) => ({ ...s, x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(bx - ax), h: Math.abs(by - ay) });

export const distToSeg = (p, s) => {
  const dx = s.x2 - s.x1, dy = s.y2 - s.y1, l2 = dx * dx + dy * dy;
  if (!l2) return Math.hypot(p.x - s.x1, p.y - s.y1);
  const t = Math.max(0, Math.min(1, ((p.x - s.x1) * dx + (p.y - s.y1) * dy) / l2));
  return Math.hypot(p.x - (s.x1 + t * dx), p.y - (s.y1 + t * dy));
};
export const hitShape = (s, p, zoom) => {
  const t = 6 / zoom;
  if (s.type === "poly") return inPoly(s.pts, p) || s.pts.some((a, i) => { const b = s.pts[(i + 1) % s.pts.length]; return distToSeg(p, { x1: a.x, y1: a.y, x2: b.x, y2: b.y }) < t; });
  if (s.type === "rect") { const q = toLocal(s, p); return q.x >= s.x - t && q.x <= s.x + s.w + t && q.y >= s.y - t && q.y <= s.y + s.h + t; }
  return distToSeg(p, s) < t + 4 / zoom;
};

// Shift on a line: lock to the nearest 45 degrees. Horizontal and vertical come back with the
// fixed coordinate copied exactly, never recomputed, so a "straight" wall is numerically straight.
export const constrainAngle = (p0, p) => {
  const dx = p.x - p0.x, dy = p.y - p0.y;
  const k = ((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 8) + 8) % 8;
  if (k === 0 || k === 4) return { x: p.x, y: p0.y };
  if (k === 2 || k === 6) return { x: p0.x, y: p.y };
  const d = (Math.abs(dx) + Math.abs(dy)) / 2;
  return { x: p0.x + Math.sign(dx) * d, y: p0.y + Math.sign(dy) * d };
};

// ---------- handles: eight on a rect plus the rotate handle above it (Slides), the two ends on a line ----------
const RECT_HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
export const ROT_HANDLE_PX = 24;   // screen px the rotate handle stands off the top edge
export const HANDLE_CURSOR = { nw: "nwse-resize", se: "nwse-resize", ne: "nesw-resize", sw: "nesw-resize",
  n: "ns-resize", s: "ns-resize", e: "ew-resize", w: "ew-resize", p1: "crosshair", p2: "crosshair", rot: "grab" };
// the resize arrow that matches the way a handle faces once the rect is turned
const HANDLE_DEG = { e: 0, se: 45, s: 90, sw: 135, w: 180, nw: 225, n: 270, ne: 315 };
const AXIS_CURSOR = ["ew-resize", "nwse-resize", "ns-resize", "nesw-resize"];
export const handleCursor = (h, rot = 0) => (h in HANDLE_DEG ? AXIS_CURSOR[((Math.round((HANDLE_DEG[h] + rot) / 45) % 4) + 4) % 4] : HANDLE_CURSOR[h] || "crosshair");
export const handlesOf = (s, zoom = 1) => {
  if (s.type === "poly") {   // one handle per point ("v0", "v1", ...), and the rotate handle above the shape
    const b = ptsBox(s.pts), cx = (b.x0 + b.x1) / 2;
    return [...s.pts.map((p, i) => ({ id: `v${i}`, x: p.x, y: p.y })), { id: "rot", x: cx, y: b.y0 - ROT_HANDLE_PX / zoom, sx: cx, sy: b.y0 }];
  }
  if (s.type !== "rect") return [{ id: "p1", x: s.x1, y: s.y1 }, { id: "p2", x: s.x2, y: s.y2 }];
  const { x0, y0, x1, y1 } = boxOf(s), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const at = { nw: [x0, y0], n: [cx, y0], ne: [x1, y0], e: [x1, cy], se: [x1, y1], s: [cx, y1], sw: [x0, y1], w: [x0, cy] };
  // a rect too small on screen keeps its corners only, so the edge handles never cover them
  const wide = s.w * zoom >= 28, tall = s.h * zoom >= 28;
  const hs = RECT_HANDLES.filter((h) => h.length === 2 || ((h === "n" || h === "s") ? wide : tall)).map((h) => ({ id: h, ...toWorld(s, { x: at[h][0], y: at[h][1] }) }));
  const stem = toWorld(s, { x: cx, y: y0 });
  return [...hs, { id: "rot", ...toWorld(s, { x: cx, y: y0 - ROT_HANDLE_PX / zoom }), sx: stem.x, sy: stem.y }];
};
export const hitHandle = (s, p, zoom) => {
  const t = HANDLE_PX / zoom;
  // rotate, then corners, then edges: on a small rect the corners win over an edge handle
  const rank = (h) => (h.id === "rot" ? 0 : h.id.length === 2 || h.id[0] === "v" ? 1 : 2);
  const hs = handlesOf(s, zoom).sort((a, b) => rank(a) - rank(b));
  return hs.find((h) => Math.hypot(p.x - h.x, p.y - h.y) <= t)?.id ?? null;
};

// ---------- hit order ----------
// Fills are translucent, so "on top" is not what the eye uses. Markers first (small, drawn last),
// then lines (thin: a click on one means that line), then rects smallest first, so a spot cut inside
// a whole-room Condition 2 zone is reachable with one click. A second click on the same spot steps
// down the list (see endGesture).
export function hitAll(env, pt) {
  const out = [];
  for (const m of [...env.markers].reverse())
    if (env.liveMarker(m) && Math.hypot(pt.x - m.x, pt.y - m.y) < env.markerRadius(m) + 4 / env.zoom) out.push(mKey(m.id));
  const live = env.shapes.map((s, i) => ({ s, i })).filter(({ s }) => env.liveShape(s) && hitShape(s, pt, env.zoom));
  const lines = live.filter(({ s }) => s.type === "line").sort((a, b) => b.i - a.i);
  const areaOf = (s) => (s.type === "poly" ? polyArea(s.pts) : s.w * s.h);
  const rects = live.filter(({ s }) => s.type !== "line").sort((a, b) => (areaOf(a.s) - areaOf(b.s)) || (b.i - a.i));
  return [...out, ...lines.map(({ s }) => sKey(s.id)), ...rects.map(({ s }) => sKey(s.id))];
}

// ---------- snapping ----------
// xs / ys: every edge and line-end coordinate, for lining one thing up with another on one axis.
// pts: the real corners and line ends, so a pointer near one lands ON it. (A sloping line's
// bounding box has two corners the line never touches; axis snapping alone would land there.)
export function snapTargets(shapes) {
  const xs = [], ys = [], pts = [];
  for (const s of shapes) {
    const b = boundsOf(s); xs.push(b.x0, b.x1); ys.push(b.y0, b.y1);
    if (s.type === "rect") pts.push(...cornersOf(s));
    else if (s.type === "poly") pts.push(...s.pts);
    else pts.push({ x: s.x1, y: s.y1 }, { x: s.x2, y: s.y2 });
  }
  return { xs, ys, pts };
}
// the smallest shift that brings one of `vals` onto one of `cands`, or null if none is within tol
export function snapDelta(vals, cands, tol) {
  let best = null;
  for (const v of vals) for (const c of cands) { const d = c - v; if (Math.abs(d) <= tol && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, at: c }; }
  return best;
}
const snapPt = (pt, t, tol, guides, { x = true, y = true } = {}) => {
  const out = { ...pt };
  if (x && y) {
    let best = null;
    for (const q of t.pts) { const d = Math.hypot(q.x - pt.x, q.y - pt.y); if (d <= tol && (!best || d < best.d)) best = { d, q }; }
    if (best) { guides.push({ x: best.q.x }, { y: best.q.y }); return { ...best.q }; }
  }
  if (x) { const sx = snapDelta([pt.x], t.xs, tol); if (sx) { out.x = sx.at; guides.push({ x: sx.at }); } }
  if (y) { const sy = snapDelta([pt.y], t.ys, tol); if (sy) { out.y = sy.at; guides.push({ y: sy.at }); } }
  return out;
};

// A turned rect resizes in its own frame: the pointer is read there, the box is resized as if it
// were upright, and the result is put back so the corner or edge opposite the handle has not moved.
export function resizeRect(orig, handle, pt, keepAspect = false) {
  if (!rotOf(orig)) return resizeBox(orig, handle, pt, keepAspect);
  const c0 = centerOf(orig), n = resizeBox(orig, handle, toLocal(orig, pt), keepAspect);
  const c = turn(centerOf(n), c0, rotOf(orig));
  return { ...n, x: c.x - n.w / 2, y: c.y - n.h / 2 };
}
function resizeBox(orig, handle, pt, keepAspect) {
  const b = boxOf(orig);
  const W = handle.includes("w"), E = handle.includes("e"), N = handle.includes("n"), S = handle.includes("s");
  if (keepAspect && handle.length === 2 && orig.w > 0 && orig.h > 0) {
    const ax = W ? b.x1 : b.x0, ay = N ? b.y1 : b.y0, ar = orig.w / orig.h;
    let w = Math.abs(pt.x - ax), h = Math.abs(pt.y - ay);
    if (w / ar > h) h = w / ar; else w = h * ar;
    return rectFrom(orig, ax, ay, ax + (pt.x < ax ? -w : w), ay + (pt.y < ay ? -h : h));
  }
  return rectFrom(orig, W ? pt.x : b.x0, N ? pt.y : b.y0, E ? pt.x : b.x1, S ? pt.y : b.y1);
}

// ---------- gestures ----------
// env: { shapes, markers, selection, zoom, liveShape(s), liveMarker(m), markerRadius(m), newId() }
// mods: { shift, ctrl, alt }
const targetsExcept = (env, base, ids) => snapTargets(base.shapes.filter((s) => env.liveShape(s) && !ids.has(s.id)));
const state = (g, patch = {}) => ({ shapes: g.base.shapes, markers: g.base.markers, selection: g.selection, guides: [], marquee: null, ...patch });

export function beginSelect(env, pt, mods = {}) {
  const base = { shapes: env.shapes, markers: env.markers };
  const add = !!(mods.shift || mods.ctrl);
  const one = onlyShapeId(env.selection);
  if (one != null) {
    const s = env.shapes.find((x) => x.id === one);
    const h = s && env.liveShape(s) ? hitHandle(s, pt, env.zoom) : null;
    if (h === "rot") return { type: "rotate", id: one, orig: s, start: pt, base, selection: env.selection };
    if (h) return { type: "resize", id: one, handle: h, orig: s, start: pt, base, selection: env.selection };
  }
  const hits = hitAll(env, pt);
  if (!hits.length) return { type: "marquee", start: pt, base, held: add ? env.selection : [], selection: add ? env.selection : [] };
  const onSel = hits.find((k) => env.selection.includes(k)) ?? null;
  const selection = onSel ? env.selection : add ? [...env.selection, hits[0]] : [hits[0]];
  return { type: "press", start: pt, base, hits, onSel, add, selection };
}

// A new shape or marker joins `base` at the press, so the rest of the gesture treats it like any other.
export function beginDraw(env, shape, pt, mods = {}) {
  const guides = [];
  const start = mods.alt ? pt : snapPt(pt, snapTargets(env.shapes.filter(env.liveShape)), SNAP_PX / env.zoom, guides);
  const s0 = shape.type === "rect" ? { ...shape, x: start.x, y: start.y, w: 0, h: 0 } : { ...shape, x1: start.x, y1: start.y, x2: start.x, y2: start.y };
  return { type: "draw", id: shape.id, orig: s0, start, base: { shapes: [...env.shapes, s0], markers: env.markers }, before: { shapes: env.shapes, markers: env.markers }, selection: [] };
}
export function beginPlace(env, marker, pt) {
  const m = { ...marker, x: pt.x, y: pt.y };
  return { type: "move", start: pt, placed: true, base: { shapes: env.shapes, markers: [...env.markers, m] }, before: { shapes: env.shapes, markers: env.markers },
           moving: { s: new Set(), m: new Set([m.id]) }, selection: [mKey(m.id)], dx: 0, dy: 0 };
}

// Ctrl-drag (Slides): the drag carries copies and the originals stay where they were.
export function cloneItems(shapes, markers, newId, patch = () => ({})) {
  const strip = ({ bothFacesPair: _pair, cavityOwner: _owner, noPair: _no, ownsCavityWith: _own, ...rest }) => rest;   // a wall pairing names two specific lines; a copy starts unpaired
  return { shapes: shapes.map((s) => ({ ...strip(s), id: newId(), ...patch(s) })), markers: markers.map((m) => ({ ...m, id: newId(), ...patch(m) })) };
}

function startMove(g, env, mods) {
  const sIds = new Set(idsOf(g.selection, "s")), mIds = new Set(idsOf(g.selection, "m"));
  if (mods.ctrl && env.newId) {
    const c = cloneItems(g.base.shapes.filter((s) => sIds.has(s.id)), g.base.markers.filter((m) => mIds.has(m.id)), env.newId);
    return { ...g, type: "move", copied: true, before: g.base,
      base: { shapes: [...g.base.shapes, ...c.shapes], markers: [...g.base.markers, ...c.markers] },
      moving: { s: new Set(c.shapes.map((s) => s.id)), m: new Set(c.markers.map((m) => m.id)) },
      selection: [...c.shapes.map((s) => sKey(s.id)), ...c.markers.map((m) => mKey(m.id))] };
  }
  return { ...g, type: "move", moving: { s: sIds, m: mIds } };
}

export function updateGesture(g, env, pt, mods = {}) {
  const tol = SNAP_PX / env.zoom, guides = [];
  if (g.type === "press") {
    if (Math.hypot(pt.x - g.start.x, pt.y - g.start.y) * env.zoom < DRAG_PX) return { g, ...state(g) };
    g = startMove(g, env, mods);
  }
  if (g.type === "move") {
    let dx = pt.x - g.start.x, dy = pt.y - g.start.y;
    if (mods.shift) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
    const moved = g.base.shapes.filter((s) => g.moving.s.has(s.id));
    if (!mods.alt && moved.length) {
      const t = targetsExcept(env, g.base, g.moving.s);
      const bs = moved.map(boundsOf);
      if (!(mods.shift && dx === 0)) { const sx = snapDelta(bs.flatMap((b) => [b.x0 + dx, b.x1 + dx]), t.xs, tol); if (sx) { dx += sx.d; guides.push({ x: sx.at }); } }
      if (!(mods.shift && dy === 0)) { const sy = snapDelta(bs.flatMap((b) => [b.y0 + dy, b.y1 + dy]), t.ys, tol); if (sy) { dy += sy.d; guides.push({ y: sy.at }); } }
    }
    g = { ...g, dx, dy };
    return { g, ...state(g, { guides,
      shapes: g.moving.s.size ? g.base.shapes.map((s) => g.moving.s.has(s.id) ? moveShape(s, dx, dy) : s) : g.base.shapes,
      markers: g.moving.m.size ? g.base.markers.map((m) => g.moving.m.has(m.id) ? { ...m, x: m.x + dx, y: m.y + dy } : m) : g.base.markers }) };
  }
  if (g.type === "resize" || g.type === "draw") {
    const o = g.orig, t = mods.alt ? null : targetsExcept(env, g.base, new Set([g.id]));
    let next;
    if (o.type === "line") {
      const fixed = g.type === "draw" || g.handle === "p2" ? { x: o.x1, y: o.y1 } : { x: o.x2, y: o.y2 };
      let p = pt;
      if (mods.shift) {
        p = constrainAngle(fixed, pt);
        // a straight line still snaps along its own run, never off it
        if (t && p.y === fixed.y) p = snapPt(p, t, tol, guides, { y: false });
        else if (t && p.x === fixed.x) p = snapPt(p, t, tol, guides, { x: false });
      } else if (t) p = snapPt(pt, t, tol, guides);
      next = g.type === "resize" && g.handle === "p1" ? { ...o, x1: p.x, y1: p.y } : { ...o, x2: p.x, y2: p.y };
    } else if (o.type === "poly") {
      // dragging one point; a position that would make the outline cross itself is not taken
      const i = Number(g.handle.slice(1)), p = t ? snapPt(pt, t, tol, guides) : pt;
      const pts = o.pts.map((q, k) => (k === i ? { x: p.x, y: p.y } : q));
      next = chainCrosses(pts, true) ? (g.last || o) : { ...o, pts };
    } else if (g.type === "draw") {
      let p = t ? snapPt(pt, t, tol, guides) : pt;
      if (mods.shift) { const d = Math.max(Math.abs(pt.x - g.start.x), Math.abs(pt.y - g.start.y)); p = { x: g.start.x + (pt.x < g.start.x ? -d : d), y: g.start.y + (pt.y < g.start.y ? -d : d) }; guides.length = 0; }
      next = rectFrom(o, g.start.x, g.start.y, p.x, p.y);
    } else {
      const keep = !!mods.shift && g.handle.length === 2;
      const p = t && !keep && !rotOf(o) ? snapPt(pt, t, tol, guides, { x: /[ew]/.test(g.handle), y: /[ns]/.test(g.handle) }) : pt;
      next = resizeRect(o, g.handle, p, keep);
    }
    g = { ...g, last: next };
    return { g, ...state(g, { guides, shapes: g.base.shapes.map((s) => s.id === g.id ? next : s) }) };
  }
  if (g.type === "rotate") {
    const o = g.orig, c = centerOf(o);
    if (Math.hypot(pt.x - g.start.x, pt.y - g.start.y) * env.zoom < DRAG_PX && !g.last) return { g, ...state(g) };
    if (o.type === "poly") {   // a many-sided shape has no angle of its own: its points are turned about its centre
      let d = (Math.atan2(pt.y - c.y, pt.x - c.x) - Math.atan2(g.start.y - c.y, g.start.x - c.x)) * 180 / Math.PI;
      if (mods.shift) d = Math.round(d / ROT_STEP) * ROT_STEP;
      const next = { ...o, pts: o.pts.map((p) => turn(p, c, d)) };
      g = { ...g, last: next };
      return { g, ...state(g, { shapes: g.base.shapes.map((s) => s.id === g.id ? next : s) }) };
    }
    let deg = Math.atan2(pt.y - c.y, pt.x - c.x) * 180 / Math.PI + 90;   // the handle points up at 0
    if (mods.shift) deg = Math.round(deg / ROT_STEP) * ROT_STEP;
    else if (!mods.alt) {
      // settle on square, or on the angle of another turned shape on this floor, so a whole angled
      // wing ends up at ONE angle and its shapes net against each other exactly
      const others = g.base.shapes.filter((s) => s.id !== g.id && s.type === "rect" && env.liveShape(s)).map(rotOf);
      let best = null;
      for (const r of [0, ...others]) for (let k = -4; k <= 4; k++) {
        const cand = r + k * 90, d = Math.abs(cand - deg);
        if (d <= ROT_SNAP_DEG && (!best || d < best.d)) best = { d, cand };
      }
      if (best) deg = best.cand;
    }
    const next = withRot(o, deg);
    g = { ...g, last: next };
    return { g, ...state(g, { shapes: g.base.shapes.map((s) => s.id === g.id ? next : s) }) };
  }
  if (g.type === "marquee") {
    const box = { x0: Math.min(g.start.x, pt.x), y0: Math.min(g.start.y, pt.y), x1: Math.max(g.start.x, pt.x), y1: Math.max(g.start.y, pt.y) };
    // PowerPoint's rule, fully enclosed: a box drawn inside a whole-room zone picks up what is in
    // it without the zone itself.
    const inBox = (b) => b.x0 >= box.x0 && b.x1 <= box.x1 && b.y0 >= box.y0 && b.y1 <= box.y1;
    const got = [...g.base.shapes.filter((s) => env.liveShape(s) && inBox(boundsOf(s))).map((s) => sKey(s.id)),
                 ...g.base.markers.filter((m) => env.liveMarker(m) && inBox({ x0: m.x, y0: m.y, x1: m.x, y1: m.y })).map((m) => mKey(m.id))];
    g = { ...g, selection: [...g.held, ...got.filter((k) => !g.held.includes(k))] };
    return { g, ...state(g, { marquee: box }) };
  }
  return { g, ...state(g) };
}

// ---------- drawing point by point (v8.0) ----------
// Not a press-drag-release: each click places a point and the outline follows the pointer between
// clicks. A click on the first point (or a second click on the last one) joins the outline back to
// the start and the shape is done. A point that would make the outline cross itself is refused.
// A draft is { shape, at, closing, ok, guides }: `at` is where the next point would land.
//
// Line categories (wall strip, containment) are placed the same way, as a CHAIN (`chain: true`):
// point 1 to point 2 is one wall, point 2 to point 3 the next, and so on. The result is ordinary,
// separate line shapes (chainToLines), exactly as if each had been dragged, so nothing downstream
// changes. A chain may cross itself, and clicking the first point adds the wall that closes the room.
export const POLY_CLOSE_PX = 10;   // screen px around the first point that means "close the shape"
const draftTargets = (env, pts) => { const t = snapTargets(env.shapes.filter(env.liveShape)); for (const p of pts) { t.xs.push(p.x); t.ys.push(p.y); } return t; };
export function polyBegin(env, shape, pt, mods = {}, { chain = false } = {}) {
  const guides = [];
  const p = mods.alt ? pt : snapPt(pt, snapTargets(env.shapes.filter(env.liveShape)), SNAP_PX / env.zoom, guides);
  return { shape: { ...shape, type: "poly", pts: [{ x: p.x, y: p.y }] }, at: p, closing: false, ok: true, guides: [], chain };
}
export function polyHover(d, env, pt, mods = {}) {
  const pts = d.shape.pts, first = pts[0], last = pts[pts.length - 1], guides = [];
  if (pts.length >= 3 && Math.hypot(pt.x - first.x, pt.y - first.y) * env.zoom <= POLY_CLOSE_PX)
    return { ...d, at: first, closing: true, ok: d.chain || !chainCrosses(pts, true), guides };
  let p = pt;
  if (mods.shift) p = constrainAngle(last, pt);
  else if (!mods.alt) p = snapPt(pt, draftTargets(env, pts), SNAP_PX / env.zoom, guides);   // own points too: square corners line up
  return { ...d, at: { x: p.x, y: p.y }, closing: false, ok: d.chain || !chainCrosses([...pts, p], false), guides };
}
// -> { draft } to carry on, or { done: shape } when the click closed it
export function polyClick(d, env, pt, mods = {}) {
  const h = polyHover(d, env, pt, mods), pts = d.shape.pts, last = pts[pts.length - 1];
  if (h.closing) return h.ok ? { done: d.shape, closed: true } : { draft: h };
  if (Math.hypot(h.at.x - last.x, h.at.y - last.y) * env.zoom < DRAG_PX) {   // a second click on the last point
    const shape = polyFinish(d);
    return shape ? { done: shape } : { draft: h };
  }
  if (!h.ok) return { draft: h };
  return { draft: { ...h, shape: { ...d.shape, pts: [...pts, h.at] } } };
}
// Enter: close it as it stands, if it is a shape yet
export const polyFinish = (d) => {
  if (d.chain) return d.shape.pts.length >= 2 ? d.shape : null;   // the walls placed so far, left open
  return d.shape.pts.length >= 3 && !chainCrosses(d.shape.pts, true) && polyArea(d.shape.pts) > 0 ? d.shape : null;
};
// a finished chain -> one ordinary line per pair of points, plus the closing one if it was closed
export function chainToLines(shape, closed, newId) {
  const { pts, type: _type, id: _id, ...base } = shape, out = [];
  const n = pts.length, m = closed && n >= 3 ? n : n - 1;
  for (let i = 0; i < m; i++) { const a = pts[i], b = pts[(i + 1) % n]; if (a.x !== b.x || a.y !== b.y) out.push({ ...base, id: newId(), type: "line", x1: a.x, y1: a.y, x2: b.x, y2: b.y }); }
  return out;
}
// Backspace: take the last point back; null once there is nothing left
export const polyBack = (d) => (d.shape.pts.length > 1 ? { ...d, shape: { ...d.shape, pts: d.shape.pts.slice(0, -1) }, closing: false } : null);

// keep(shape) decides whether a drawn shape is real or an accidental click (quantities.keepDrawnShape).
// `changed` says whether the gesture altered shapes or markers; `undo` is the snapshot to push if so.
export function endGesture(g, env, { keep = () => true } = {}) {
  const before = g.before || g.base;
  const done = (patch) => ({ shapes: g.base.shapes, markers: g.base.markers, selection: g.selection, changed: false, undo: before, clicked: false, ...patch });
  if (g.type === "press") {
    // a click, no drag. On something already selected: Shift takes it out; otherwise several
    // selected collapses to this one, and one selected steps to the next shape under the pointer.
    if (!g.onSel) return done({ clicked: true });
    if (g.add) return done({ clicked: true, selection: g.selection.filter((k) => k !== g.onSel) });
    if (g.selection.length > 1) return done({ clicked: true, selection: [g.onSel] });
    return done({ clicked: true, selection: [g.hits[(g.hits.indexOf(g.onSel) + 1) % g.hits.length]] });
  }
  if (g.type === "move") {
    const changed = !!(g.placed || g.copied || g.dx || g.dy);
    const r = updateMoveResult(g);
    return done({ ...r, changed });
  }
  if (g.type === "resize" || g.type === "rotate") {
    if (!g.last) return done({});
    return done({ shapes: g.base.shapes.map((s) => s.id === g.id ? g.last : s), changed: true });
  }
  if (g.type === "draw") {
    const s = g.last || g.orig;
    if (!keep(s)) return done({ shapes: before.shapes, selection: [], clicked: true });
    return done({ shapes: g.base.shapes.map((x) => x.id === g.id ? s : x), selection: [sKey(g.id)], changed: true });
  }
  return done({});
}
const updateMoveResult = (g) => ({
  shapes: g.moving.s.size ? g.base.shapes.map((s) => g.moving.s.has(s.id) ? moveShape(s, g.dx, g.dy) : s) : g.base.shapes,
  markers: g.moving.m.size ? g.base.markers.map((m) => g.moving.m.has(m.id) ? { ...m, x: m.x + g.dx, y: m.y + g.dy } : m) : g.base.markers,
});
// Esc mid-drag: everything goes back to how it was at the press.
export const cancelGesture = (g, selectionAtPress) => { const b = g.before || g.base; return { shapes: b.shapes, markers: b.markers, selection: selectionAtPress }; };

// What the pointer would do here, for the cursor. Mirrors beginSelect's order.
export function hoverCursor(env, pt) {
  const one = onlyShapeId(env.selection);
  if (one != null) {
    const s = env.shapes.find((x) => x.id === one);
    const h = s && env.liveShape(s) ? hitHandle(s, pt, env.zoom) : null;
    if (h) return handleCursor(h, rotOf(s));
  }
  return hitAll(env, pt).length ? "move" : "default";
}

// ---------- undo / redo ----------
// An entry is { shapes, markers, rooms? }. `rooms` rides only on an entry whose operation changed
// rooms (deleting a room), so undoing a shape edit never rolls back a typed ceiling height (v7.1).
export const emptyHistory = { past: [], future: [] };
export const histPush = (h, entry) => ({ past: [...h.past.slice(-(HISTORY_MAX - 1)), entry], future: [] });
const mirror = (entry, cur) => ({ shapes: cur.shapes, markers: cur.markers, ...(entry.rooms ? { rooms: cur.rooms } : {}) });
export function histUndo(h, cur) {
  if (!h.past.length) return null;
  const entry = h.past[h.past.length - 1];
  return { restore: entry, history: { past: h.past.slice(0, -1), future: [...h.future, mirror(entry, cur)] } };
}
export function histRedo(h, cur) {
  if (!h.future.length) return null;
  const entry = h.future[h.future.length - 1];
  return { restore: entry, history: { past: [...h.past, mirror(entry, cur)], future: h.future.slice(0, -1) } };
}

// ---------- clipboard ----------
// Copy puts this text on the SYSTEM clipboard, so a screenshot copied earlier can never be pasted
// in as a new plan image by the Ctrl+V that was meant for the shapes.
export const CLIP_PREFIX = "bml-markup-clip:";
export const clipText = (shapes, markers) => CLIP_PREFIX + JSON.stringify({ shapes, markers });
export function parseClip(text) {
  if (typeof text !== "string" || !text.startsWith(CLIP_PREFIX)) return null;
  try {
    const d = JSON.parse(text.slice(CLIP_PREFIX.length));
    const okShape = (s) => s && ((s.type === "rect" && [s.x, s.y, s.w, s.h].every(Number.isFinite) && (s.rot == null || Number.isFinite(s.rot))) || (s.type === "line" && [s.x1, s.y1, s.x2, s.y2].every(Number.isFinite)) || (s.type === "poly" && Array.isArray(s.pts) && s.pts.length >= 3 && s.pts.every((q) => q && Number.isFinite(q.x) && Number.isFinite(q.y)))) && typeof s.cat === "string";
    const okMarker = (m) => m && typeof m.kind === "string" && Number.isFinite(m.x) && Number.isFinite(m.y);
    return { shapes: (d.shapes || []).filter(okShape), markers: (d.markers || []).filter(okMarker) };
  } catch { return null; }
}

// ---------- view: wheel and zoom ----------
const clampZoom = (z) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));
// (cx, cy) is the point on screen that must stay still, in the canvas wrapper's own pixels
export const zoomAt = (view, cx, cy, nz) => {
  const z = clampZoom(nz);
  return { zoom: z, pan: { x: cx - (cx - view.pan.x) * (z / view.zoom), y: cy - (cy - view.pan.y) * (z / view.zoom) } };
};
export function wheelAction(e, wheelZooms = WHEEL_ZOOMS) {
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;   // lines / pages to px
  const dx = e.deltaX * unit, dy = e.deltaY * unit;
  // a trackpad pinch arrives as Ctrl + wheel with small deltas; the exponent keeps it smooth
  if (e.ctrlKey || e.metaKey) return { type: "zoom", factor: Math.exp(-dy * 0.0015 * (Math.abs(dy) < 50 ? 6 : 1)) };
  if (wheelZooms) return { type: "zoom", factor: dy < 0 ? 1.12 : 1 / 1.12 };
  return e.shiftKey && !dx ? { type: "pan", dx: -dy, dy: 0 } : { type: "pan", dx: -dx, dy: -dy };
}
