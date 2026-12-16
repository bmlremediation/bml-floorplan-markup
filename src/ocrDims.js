// v7.11 (PA-2026-12-14-04) — browser side of the dimension-label eraser: runs OCR (tesseract.js,
// loaded only when the button is pressed; its engine and English data come from the jsDelivr CDN on
// first use) over the floor's plan image three times, upright and turned each way, because plans
// print vertical walls' lengths and narrow rooms' sizes on their side. Returns boxes in plan pixels.
import { linesFromTesseract, dimBoxesFromLines, unrotateBox, dedupeBoxes } from "./dimErase.js";

const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

// Each pass misses different labels (BMLJ00861 test, 16 Dec 2026: 12 to 13 of 21 labels per pass,
// 18 of 21 for these five together, about 40 s). The rest are added by hand with the eraser box.
export const DEFAULT_PASSES = [
  { psm: "11" },                              // sparse text, the plan as drawn
  { psm: "11", threshold: 160 },              // only dark ink: fills and markup colours drop out
  { psm: "11", threshold: 160, maxSide: 9300 },  // the same, enlarged further
  { psm: "12" },                              // sparse text with orientation detection
  { psm: "12", threshold: 160 },
];

function drawPass(im, W, H, rot, { threshold = 0, maxSide = 6000 }) {
  const k = Math.max(1, Math.min(3, maxSide / Math.max(W, H)));   // small plan text reads far better enlarged
  const sw = Math.round(W * k), sh = Math.round(H * k);
  const cv = document.createElement("canvas");
  cv.width = rot === "none" ? sw : sh; cv.height = rot === "none" ? sh : sw;
  const g = cv.getContext("2d", { willReadFrequently: !!threshold });
  g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height);
  g.filter = "grayscale(1)";
  if (rot === "cw") { g.translate(sh, 0); g.rotate(Math.PI / 2); }
  if (rot === "ccw") { g.translate(0, sw); g.rotate(-Math.PI / 2); }
  g.drawImage(im, 0, 0, sw, sh);
  if (threshold) {
    const d = g.getImageData(0, 0, cv.width, cv.height), a = d.data;
    for (let j = 0; j < a.length; j += 4) { const v = a[j] < threshold ? 0 : 255; a[j] = a[j + 1] = a[j + 2] = v; }
    g.putImageData(d, 0, 0);
  }
  return { cv, k, sw, sh };
}

export async function findDimBoxes(src, { W: W0, H: H0, onProgress = () => {}, passes = DEFAULT_PASSES } = {}) {
  const { createWorker } = await import("tesseract.js");
  const im = await loadImg(src);
  const W = W0 || im.naturalWidth, H = H0 || im.naturalHeight;   // plan pixels, as the markup uses them
  const worker = await createWorker("eng");
  try {
    const found = [];
    const runs = passes.flatMap((p) => ["none", "cw", "ccw"].map((rot) => [p, rot]));
    for (const [i, [p, rot]] of runs.entries()) {
      onProgress(`Reading the plan (${i + 1} of ${runs.length})…`);
      await worker.setParameters({ tessedit_pageseg_mode: p.psm });
      const { cv, k, sw, sh } = drawPass(im, W, H, rot, p);
      const { data } = await worker.recognize(cv, {}, { blocks: true });
      for (const b of dimBoxesFromLines(linesFromTesseract(data), { pad: Math.round(3 * k) })) {
        const u = unrotateBox(b, rot, sw, sh);
        found.push({ ...u, x: u.x / k, y: u.y / k, w: u.w / k, h: u.h / k });
      }
    }
    return dedupeBoxes(found).map((b) => ({ x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h), src: "ocr", text: b.text }));
  } finally {
    await worker.terminate();
  }
}
