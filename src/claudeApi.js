// v7.12 — window.bmlClaude: hands the scope images and both JSON files to Claude without a click or a download
// (CO 15 Dec 2026: the browser's Save dialog took the keyboard while Jordan was typing). Reads only: it never
// changes the floor on screen and never writes a job.
// getJob() returns the open job's handlers from the newest render, or null when no job is open.

const toBase64 = (bytes) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const sha256 = async (bytes) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");

// floors: "all" or a list of floor ids or names. "All" skips floors with nothing drawn; a floor asked for by name
// must exist, be the only one of that name and have markup.
export function pickFloors(all, wanted) {
  if (wanted === "all") {
    const used = all.filter((f) => f.hasMarkup);
    if (!used.length) throw new Error("nothing is marked up on this job yet");
    return used;
  }
  if (!Array.isArray(wanted) || !wanted.length) throw new Error('floors must be "all" or a list of floor names or ids');
  return [...new Set(wanted.map((w) => {
    const hit = all.filter((f) => f.id === w || (f.name || "").trim() === String(w).trim());
    if (hit.length !== 1) throw new Error(`${hit.length ? "more than one floor is" : "no floor is"} called "${w}"; floors: ${all.map((f) => `${f.name || "(no name)"} [${f.id}]`).join(", ")}`);
    if (!hit[0].hasMarkup) throw new Error(`nothing is marked up on floor "${w}"`);
    return hit[0];
  }))];
}

export function makeClaudeApi({ version, getJob }) {
  let cache = new Map(), cacheJob = null;
  const job = () => { const j = getJob(); if (!j) throw new Error("open a job first"); return j; };
  return {
    version,
    exportScope: async ({ floors = "all", noDims = false } = {}) => {
      const j = job();
      const out = [], parts = new Map();
      for (const f of pickFloors(j.floors, floors)) {
        for (const im of await j.renderFloor(f.id, { noDims: !!noDims })) {
          const bytes = new Uint8Array(await im.blob.arrayBuffer()), b64 = toBase64(bytes);
          // two floors with the same name would share a filename: the second one carries its floor id
          const name = parts.has(im.name) ? im.name.replace(/\.png$/, `_${f.id}.png`) : im.name;
          parts.set(name, b64);
          out.push({ name, floor: f.name || "", overlay: im.overlay, noDims: !!noDims, bytes: bytes.length, sha256: await sha256(bytes), b64len: b64.length });
        }
      }
      if (cacheJob !== j.id) { cache = new Map(); cacheJob = j.id; }
      parts.forEach((v, k) => cache.set(k, v));
      return out;
    },
    readPart: (name, offset = 0, length = 200000) => {
      if (!cache.has(name)) throw new Error(`no image called "${name}": run exportScope first`);
      return cache.get(name).slice(offset, offset + length);
    },
    exportProject: async () => job().projectText(),
    exportQuantities: async () => job().quantitiesText(),
    clear: () => { cache = new Map(); cacheJob = null; },
  };
}
