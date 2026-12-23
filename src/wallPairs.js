// v8.2 (Jordan 23 Dec 2026) — back-to-back wall strips are found from the drawing, not paired by hand.
// Two wall-strip lines are the two faces of one wall when they run parallel, a wall's thickness apart,
// alongside each other. The open frame between them is one cavity, so the engine counts it once.
// Pure: no React, no DOM. All drawing coordinates are plan pixels; `scaleOf` gives metres per pixel.

export const PAIR_MAX_GAP_M = 0.25;    // face to face; thicker than this is two walls
export const PAIR_MIN_SHARED_M = 0.2;  // shorter than this is two lines touching at a corner
const PAIR_MAX_ANGLE_DEG = 8;
const SAME_ROOM_MIN_GAP_M = 0.04;      // inside one room, lines on top of each other are one face drawn twice

const has = (list, id) => Array.isArray(list) && list.includes(id);
export const isDismissed = (a, b) => has(a.noPair, b.id) || has(b.noPair, a.id);

// Where line b sits along line a, in metres from a's first point: the stretch they share and the gap.
function alongside(a, b, sc) {
  const ax = a.x2 - a.x1, ay = a.y2 - a.y1, bx = b.x2 - b.x1, by = b.y2 - b.y1;
  const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
  if (!la || !lb) return null;
  const cos = Math.min(1, Math.abs(ax * bx + ay * by) / (la * lb));
  if (Math.acos(cos) * 180 / Math.PI > PAIR_MAX_ANGLE_DEG) return null;
  const ux = ax / la, uy = ay / la;
  const rel = (x, y) => ({ t: (x - a.x1) * ux + (y - a.y1) * uy, n: -(x - a.x1) * uy + (y - a.y1) * ux });
  const [p, q] = [rel(b.x1, b.y1), rel(b.x2, b.y2)].sort((m, n) => m.t - n.t);
  const lo = Math.max(0, p.t), hi = Math.min(la, q.t);
  if (hi <= lo) return null;
  const nAt = p.n + ((lo + hi) / 2 - p.t) / (q.t - p.t) * (q.n - p.n);
  // b's own distance along b, for a point at distance t along a (b may be drawn the other way round)
  const forward = ax * bx + ay * by >= 0;
  const bStart = rel(b.x1, b.y1).t;
  const toB = (t) => (forward ? t - bStart : bStart - t);
  return { lo: lo * sc, hi: hi * sc, gap: Math.abs(nAt) * sc, n: nAt, ux, uy, toB: (m) => toB(m / sc) * sc,
           fromB: (m) => (forward ? bStart + m / sc : bStart - m / sc) * sc };
}

const subtract = (pieces, [c, d]) => pieces.flatMap(([a, b]) =>
  d <= a || c >= b ? [[a, b]] : [...(c > a ? [[a, c]] : []), ...(d < b ? [[d, b]] : [])]);

/**
 * lines: wall_strip line shapes (any order). heightOf(s) = strip height m. roomRank(s) = export order of its room.
 * Returns { pairs, dismissed }.
 *   pairs: {a, b, sharedM, frameM2, owner (shape whose room counts the cavity), manual, seg (plan px, for drawing)}
 *   dismissed: {a, b, sharedM} that would pair but were unticked.
 * A stretch of a face is paired at most once, so two lines drawn over each other can't take the same cavity twice,
 * and one long wall can back onto several shorter ones.
 */
export function findWallPairs(lines, { scaleOf, heightOf, floorOf = (s) => s.floorId, roomRank = () => 0 }) {
  const faces = lines.filter((s) => s.cat === "wall_strip" && s.type === "line" && !s.skirtingOnly && scaleOf(s));
  const candidates = [], dismissed = [];
  for (let i = 0; i < faces.length; i++) {
    for (let j = i + 1; j < faces.length; j++) {
      const a = faces[i], b = faces[j];
      if (floorOf(a) !== floorOf(b)) continue;
      const g = alongside(a, b, scaleOf(a));
      // a pairing made by hand before v8.2 still counts, on the length of the shorter face as it did then
      const manual = !!a.bothFacesPair && a.bothFacesPair === b.bothFacesPair;
      const near = g && g.gap <= PAIR_MAX_GAP_M && g.hi - g.lo >= PAIR_MIN_SHARED_M
        && (a.room !== b.room || g.gap >= SAME_ROOM_MIN_GAP_M);
      if (!manual && !near) continue;
      if (isDismissed(a, b)) { dismissed.push({ a, b, sharedM: g ? g.hi - g.lo : 0 }); continue; }
      candidates.push({ a, b, g, manual });
    }
  }
  const lenM = (s) => Math.hypot(s.x2 - s.x1, s.y2 - s.y1) * scaleOf(s);
  const size = (c) => (c.g ? c.g.hi - c.g.lo : 0);
  candidates.sort((x, y) => (y.manual - x.manual)
    || ((x.a.room === x.b.room) - (y.a.room === y.b.room))      // two rooms' faces before two lines in one room
    || (size(y) - size(x)) || ((x.g?.gap ?? 0) - (y.g?.gap ?? 0))
    || (x.a.id - y.a.id) || (x.b.id - y.b.id));

  const used = new Map();   // shape id -> [from, to] stretches already paired, metres from its first point
  const take = (s, iv) => used.set(s.id, [...(used.get(s.id) || []), iv]);
  const pairs = [];
  for (const { a, b, g, manual } of candidates) {
    let sharedM, pieces = [];
    if (manual) {
      sharedM = Math.min(lenM(a), lenM(b));
      take(a, [0, lenM(a)]); take(b, [0, lenM(b)]);
      if (g) pieces = [[g.lo, g.hi]];
    } else {
      pieces = [[g.lo, g.hi]];
      for (const iv of used.get(a.id) || []) pieces = subtract(pieces, iv);
      for (const [c, d] of used.get(b.id) || []) pieces = subtract(pieces, [g.fromB(c), g.fromB(d)].sort((m, n) => m - n));
      sharedM = pieces.reduce((t, [c, d]) => t + d - c, 0);
      if (sharedM < PAIR_MIN_SHARED_M) continue;
      for (const [c, d] of pieces) { take(a, [c, d]); take(b, [g.toB(c), g.toB(d)].sort((m, n) => m - n)); }
    }
    const hA = heightOf(a), hB = heightOf(b);
    // A hand pairing keeps the figures it had: the smaller face, and with no room chosen the first one.
    const faceA = lenM(a) * hA, faceB = lenM(b) * hB;
    // Which room counts the cavity: the choice made in the panel, else the bigger face, else the first room.
    const owner = has(a.ownsCavityWith, b.id) || (manual && a.cavityOwner) ? a
      : has(b.ownsCavityWith, a.id) || (manual && b.cavityOwner) ? b
        : !manual && faceB > faceA + 0.005 ? b
          : !manual && faceA > faceB + 0.005 ? a
            : roomRank(b) < roomRank(a) ? b : a;
    let seg = null;
    if (pieces.length) {
      const sc = scaleOf(a), [c, d] = [pieces[0][0] / sc, pieces[pieces.length - 1][1] / sc], off = g.n / 2;
      const at = (t) => [a.x1 + g.ux * t - g.uy * off, a.y1 + g.uy * t + g.ux * off];
      const [x1, y1] = at(c), [x2, y2] = at(d);
      seg = { x1, y1, x2, y2 };
    }
    pairs.push({ a, b, sharedM, frameM2: manual ? Math.min(faceA, faceB) : sharedM * Math.min(hA, hB), owner, manual, seg });
  }
  return { pairs, dismissed };
}

/** The shape changes for unticking / re-ticking a pair, and for choosing which room counts it. */
export function setPaired(shapes, aId, bId, paired) {
  return shapes.map((s) => {
    if (s.id !== aId && s.id !== bId) return s;
    const other = s.id === aId ? bId : aId;
    const rest = (s.noPair || []).filter((x) => x !== other);
    const next = { ...s, noPair: paired ? rest : [...rest, other] };
    if (!next.noPair.length) delete next.noPair;
    if (!paired) { delete next.bothFacesPair; delete next.cavityOwner; }   // unticking ends an old hand pairing
    return next;
  });
}

export function setCavityOwner(shapes, ownerId, otherId) {
  return shapes.map((s) => {
    if (s.id !== ownerId && s.id !== otherId) return s;
    const other = s.id === ownerId ? otherId : ownerId;
    const rest = (s.ownsCavityWith || []).filter((x) => x !== other);
    const next = { ...s, ownsCavityWith: s.id === ownerId ? [...rest, other] : rest };
    if (!next.ownsCavityWith.length) delete next.ownsCavityWith;
    if (next.bothFacesPair) next.cavityOwner = s.id === ownerId;
    return next;
  });
}
