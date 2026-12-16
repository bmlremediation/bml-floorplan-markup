// v7.11 (Jordan 14 Dec 2026, PA-2026-12-14-04, BMLJ00861) — Tier 1 no-dimension exports.
// Encircle floor plans print each room's size under its name ("Kitchen" / "2.91 m x 3.37 m"). Those
// numbers are part of the PLAN IMAGE, not the markup, so a no-dimension export must paint them out.
// The app finds them by text recognition (OCR) and saves the boxes on the floor (floor.eraseBoxes),
// where they can be checked, deleted, or added to by hand with the eraser box tool. Nothing here
// changes a quantity or the export JSON; it only affects the no-dimension PNG.
//
// Pure functions only (no DOM, no OCR engine), so they run under node:test.

// One token of a dimension label: a number ("2.91", "3,37", "2.91m"), a unit ("m", "m."), or the
// times sign ("x", "X", "×", "*"; OCR often reads × as x or X).
const NUM = /^\d{1,3}([.,]\d{1,3})?(m|m\.)?$/i;
const UNIT = /^m\.?$/i;
const TIMES = /^[x×X*]$/;
const isTok = (t) => NUM.test(t) || UNIT.test(t) || TIMES.test(t);

// A whole-label test for a line of text, e.g. "2.91 m x 3.37 m", "2.91mx3.37m", "10 x 4.2 m".
export const DIM_LABEL = /\d{1,3}(?:[.,]\d{1,3})?\s*m?\.?\s*[x×X*]\s*\d{1,3}(?:[.,]\d{1,3})?\s*m\b/i;
export const isDimLabel = (text) => DIM_LABEL.test(String(text || ""));
// A single wall length, e.g. "2.82 m" (OCR often drops the point: "282m"). The unit is required,
// so a bare number ("4", a door number) is never erased.
export const LENGTH_LABEL = /^\d{1,3}(?:[.,]\d{1,3})?\s*m\.?$/i;
export const isLengthLabel = (text) => LENGTH_LABEL.test(String(text || "").trim());

// Split glued OCR words ("2.91mx3.37m") into tokens.
const splitGlued = (t) => String(t).trim().split(/(?<=\d|m)(?=[x×X*])|(?<=[x×X*])(?=\d)/);

/**
 * From OCR lines [{text, words:[{text, bbox:{x0,y0,x1,y1}}]}], return the boxes to erase:
 * one box per dimension label, covering only the label's own words (the room name on the same
 * line stays). pad = extra pixels around each box (anti-aliased edges of the glyphs).
 */
export function dimBoxesFromLines(lines, { pad = 3, minConfidence = 0 } = {}) {
  const out = [];
  for (const ln of lines || []) {
    const words = (ln.words || []).filter((w) => w && w.bbox && (w.confidence ?? 100) >= minConfidence);
    if (!words.length) continue;
    // contiguous runs of dimension-like words
    let run = [];
    const flush = () => {
      const text = run.map((w) => w.text).join(" ");
      if (run.length && (isDimLabel(text) || isLengthLabel(text))) {
        const x0 = Math.min(...run.map((w) => w.bbox.x0)), y0 = Math.min(...run.map((w) => w.bbox.y0));
        const x1 = Math.max(...run.map((w) => w.bbox.x1)), y1 = Math.max(...run.map((w) => w.bbox.y1));
        out.push({ x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad, src: "ocr", text });
      }
      run = [];
    };
    for (const w of words) {
      const toks = splitGlued(w.text).filter(Boolean);
      if (toks.length && toks.every(isTok)) run.push(w);
      else flush();
    }
    flush();
  }
  return out;
}

// Shift boxes found on an image drawn at (dx, dy) and scaled by k back into plan pixels.
export const toPlanBoxes = (boxes, { dx = 0, dy = 0, k = 1 } = {}) =>
  boxes.map((b) => ({ ...b, x: (b.x - dx) / k, y: (b.y - dy) / k, w: b.w / k, h: b.h / k }));

// Boxes found on a copy of a W x H image rotated 90 degrees ("cw" or "ccw"), mapped back to the
// original image (plans print vertical walls' lengths and narrow rooms' sizes on their side).
export function unrotateBox(b, rot, W, H) {
  if (rot === "cw") return { ...b, x: b.y, y: H - (b.x + b.w), w: b.h, h: b.w };
  if (rot === "ccw") return { ...b, x: W - (b.y + b.h), y: b.x, w: b.h, h: b.w };
  return b;
}

// Two passes can find the same label: keep one box where two overlap by more than half.
export function dedupeBoxes(boxes) {
  const out = [];
  const area = (b) => b.w * b.h;
  const inter = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  for (const b of boxes) {
    const hit = out.find((o) => inter(o, b) > 0.5 * Math.min(area(o), area(b)));
    if (!hit) out.push(b);
    else if (area(b) > area(hit)) Object.assign(hit, b);
  }
  return out;
}

// Background colour for a box: the most common colour on a 2 px ring just outside it (a plan's
// room fill is flat, so the mode beats a mean that the text's dark pixels would pull down).
// rgba = Uint8ClampedArray of the whole image, W x H. Returns [r, g, b].
export function ringColour(rgba, W, H, box, ring = 2) {
  const counts = new Map();
  const x0 = Math.max(0, Math.floor(box.x) - ring), y0 = Math.max(0, Math.floor(box.y) - ring);
  const x1 = Math.min(W - 1, Math.ceil(box.x + box.w) + ring - 1), y1 = Math.min(H - 1, Math.ceil(box.y + box.h) + ring - 1);
  const add = (x, y) => {
    const i = (y * W + x) * 4;
    const key = (rgba[i] >> 3) << 10 | (rgba[i + 1] >> 3) << 5 | (rgba[i + 2] >> 3);
    const c = counts.get(key) || { n: 0, r: 0, g: 0, b: 0 };
    c.n++; c.r += rgba[i]; c.g += rgba[i + 1]; c.b += rgba[i + 2];
    counts.set(key, c);
  };
  for (let x = x0; x <= x1; x++) for (let d = 0; d < ring; d++) { if (y0 + d <= y1) add(x, y0 + d); if (y1 - d >= y0) add(x, y1 - d); }
  for (let y = y0 + ring; y <= y1 - ring; y++) for (let d = 0; d < ring; d++) { if (x0 + d <= x1) add(x0 + d, y); if (x1 - d >= x0) add(x1 - d, y); }
  let best = null;
  for (const c of counts.values()) if (!best || c.n > best.n) best = c;
  return best ? [Math.round(best.r / best.n), Math.round(best.g / best.n), Math.round(best.b / best.n)] : [255, 255, 255];
}

// Flatten tesseract.js output (data.blocks -> paragraphs -> lines -> words) to lines.
export const linesFromTesseract = (data) =>
  (data?.blocks || []).flatMap((b) => (b.paragraphs || []).flatMap((p) => p.lines || []));
