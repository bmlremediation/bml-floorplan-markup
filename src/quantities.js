import { findWallPairs } from "./wallPairs.js";
// ---------- quantities + export (pure) ----------
// Extracted from App.jsx for v7.5 (CO-2026-09-22-MARKUP) so the quantities export can be computed
// HEADLESSLY — by the test harness and by "Open PROJECT.json → Export quantities" — through the
// SAME code path the live editor uses. Everything here is a pure function of the job state; no
// React, no DOM, no storage. App.jsx calls makeQuantities() once per render.
// ---------- BML markup convention (v3.2 — mirrors bml-floorplan-quantify-quote) ----------
// "Full strip" removed (v3.1): floor_strip + ceiling_strip drawn separately instead.
// roof_void_decon / floor_protection (v3.2) are PROPERTY-SCOPE: room assignment is ignored,
// they're excluded from every per-room row and from the UNASSIGNED flag, and are aggregated
// globally into the Property-wide block / export.property block instead.
export const CATS = [
  { id: "floor_strip",   label: "Strip floor coverings + remediate subfloor surface",              kind: "fill", color: "#FF00FF" },
  { id: "ceiling_strip", label: "Strip ceiling linings + remediate cavity surfaces then contain",   kind: "fill", color: "#FFFF00" },
  { id: "condition2",    label: "Condition 2 clean all surfaces",                                   kind: "fill", color: "#00B0F0" },
  { id: "cabinetry",     label: "Cabinetry strip",                                                   kind: "fill", color: "#6600FF" },
  { id: "contingent",    label: "Contingent (provisional)",                                          kind: "fill", color: "#FF9900" },
  { id: "wall_strip",    label: "Wall strip",                                                        kind: "line", color: "#EE0000" },
  { id: "containment",   label: "Containment set-up",                                                kind: "line", color: "#4EA72E" },
  // v5.0 — roof-void decon is ROOM-scoped when drawn inside an explicit void room (that is what
  // void-as-room means). propertyScope is retained as the FALLBACK for shapes not yet inside one:
  // it keeps them out of an ordinary room's scope (where they would silently become that room's
  // quantity) and routes them to the legacy export block plus a hard migration ERROR instead.
  { id: "roof_void_decon", label: "Roof void decontamination (roof voids only)", kind: "fill", color: "#795548", propertyScope: true },
  { id: "floor_protection", label: "Floor protection",                          kind: "fill", color: "#9E9E9E", propertyScope: true },
];
export const catById = (id) => CATS.find((c) => c.id === id);
// v7.5 item 2 (CO-2026-09-22-MARKUP) — LEFT-BAR order: Condition 2 first (it is drawn first on
// almost every job — it defines the zone the strip items sit inside), every other item in its
// v7.4 order. PRESENTATION ONLY: CATS itself is untouched, so shape-type ids, every quantity
// loop and the export key order are exactly as before. The scope-image legend follows this order.
export const LEFT_BAR_CATS = [catById("condition2"), ...CATS.filter((c) => c.id !== "condition2")];
// v6.0 item 3 — categories that can carry an insulation-removal flag. A strip-ceiling and a
// roof-void shape routinely cover the SAME void from two directions; where both are flagged the
// overlap must be counted ONCE (see computeInsulationRemoval).
// v7.9 item 15b — a contingent rect narrower than this (m) is flagged as a likely wall strip.
export const CONT_THIN_M = 0.3;
export const INSULATION_CATS = new Set(["roof_void_decon", "ceiling_strip"]);

// Void-room types. v6.0 RETIRES ceiling_void (Jordan 7 Aug 2026): a ceiling void between two
// storeys is scoped with the STRIP-CEILING shape and its insulation option, not as its own
// room. Only a ROOF void — between the top floor and the roof — is still a room.
// The engine keys off void_type and NEVER off the room name; names are free text.
export const VOID_TYPES = [
  { value: "roof_void", label: "Roof void", hint: "between the top floor and the roof" },
  // v7.8 item 5 (Jordan 18 Nov 2026) — a subfloor void / crawlspace is a room like the roof void.
  // Exported as void_type "subfloor"; quantify keys its subfloor air-mover CONFIRM off this, the
  // room name only as a legacy fallback. Never inferred from a name here either.
  { value: "subfloor", label: "Subfloor void", hint: "the crawlspace under a suspended floor" },
];
// The badge shown beside a void room (left bar, quantities panel). ceiling_void is legacy-only.
export const voidBadge = (vt) => ({ roof_void: "ROOF VOID", subfloor: "SUBFLOOR", ceiling_void: "CEILING VOID" }[vt] || String(vt || "").toUpperCase());
// Retained ONLY so pre-v6.0 saved jobs can still be read and flagged. Never offered as a choice
// and never written to a new room — existing data is flagged for Jordan, never silently rebound.
export const RETIRED_VOID_TYPES = new Set(["ceiling_void"]);
export const DEFAULT_PROPERTY = {
  // v7.0 (CO 2026-08-27 item 8): the equipment UNIT-COUNT inputs (afd_units, dehum_units,
  // drymatic_units, ac_split_units) are GONE — counts now come from placed markers. The ×days
  // inputs stay (duration is job-level). drying_mat_units/days are DEAD (item 4), and the
  // 27 Aug ADDENDUM removed the property drying-mats m² box too: mats area has exactly ONE
  // entry point — heat_mats_m2 on the Drymatic Boost markers. Two entry points for the same
  // physical product was confusing.
  afd_days: "", dehum_days: "", dbkii_days: "",
  drymatic_days: "",
  air_mover_units: "", air_mover_days: "",
  ac_ducted_units: "", ac_duct_removal_rooms: "", prv_areas: "",
  asbestos_testing: false, asbestos_tests: "",
  // v8.3 — contents: one base and any number of numbered options; waste: one method. The old keys
  // (contents_packout, contents_inventory, contents_storage, skip_bin) are derived at export only.
  contents: { base: "", base_inventory: false, options: [] }, contents_mapped: false, waste_method: "",
  roof_void_mode: "all_surfaces",
  // v7.5 item 7 — Claims Hero job? true | false | null. REQUIRED choice with NO default: null until
  // Jordan picks Yes/No in the job header. NEVER inferred from the client / company / project name.
  ch: null,
};
// v7.5 item 7 — only an explicit boolean counts; anything else is "not set".
export const chOfProperty = (p) => (p?.ch === true || p?.ch === false ? p.ch : null);
// v7.6 (Jordan 13 Nov 2026) — contents inventory is a three-way choice: "included" (priced in the
// base), "optional" (an optional quote line) or "" (not selected). A job saved before v7.6 holds a
// boolean: true reads as "included" (Jordan: a tick means base), false as not selected.
export const inventoryOfProperty = (p) => {
  const v = p?.contents_inventory;
  if (v === true || v === "included") return "included";
  if (v === "optional") return "optional";
  return "";
};
// v8.3 (Jordan 24 Dec 2026, BMLJ00885) — contents options and waste handling.
export const CONTENTS_METHODS = [
  { value: "onsite_location",  label: "Pack-out to an on-site location" },
  { value: "onsite_container", label: "Pack-out to an on-site shipping container" },
  { value: "offsite",          label: "Pack-out to off-site storage, with inventory" },
];
export const CONTENTS_BASES = [
  { value: "", label: "not selected" },
  { value: "customer", label: "Contents removed by customer" },
  ...CONTENTS_METHODS,
  { value: "none", label: "No contents in the zone" },
];
export const CONTENTS_OPTIONS = [...CONTENTS_METHODS, { value: "inventory", label: "Inventory only" }];
export const WASTE_METHODS = [
  { value: "", label: "not set" },
  { value: "skip", label: "Skip bin" },
  { value: "trailer", label: "Waste trailer" },
  { value: "van", label: "Van to workshop" },
];
const isMethod = (v) => CONTENTS_METHODS.some((m) => m.value === v);
// The stored choice: { base, base_inventory (Jordan's own tick), options (in the order ticked) }.
// A job saved before v8.3 is mapped from its old keys.
export const contentsStored = (p) => {
  const c = p?.contents;
  if (c && typeof c === "object") {
    const base = CONTENTS_BASES.some((b) => b.value === c.base) ? c.base : "";
    const options = (Array.isArray(c.options) ? c.options : []).filter((o, i, a) => CONTENTS_OPTIONS.some((x) => x.value === o) && a.indexOf(o) === i);
    return { base, base_inventory: !!c.base_inventory, options };
  }
  const st = p?.contents_storage, inv = inventoryOfProperty(p);
  const base = st === "offsite" ? "offsite" : p?.contents_packout || st === "onsite" ? "onsite_location" : "";
  return { base, base_inventory: inv === "included", options: inv === "optional" && base !== "offsite" ? ["inventory"] : [] };
};
// What the choice means: off-site storage always carries the inventory ("We can't take custody of
// contents without an inventory"), and an option that repeats the base is dropped.
export const contentsOf = (p) => {
  const c = contentsStored(p);
  const base_inventory = c.base === "offsite" || c.base_inventory;
  return { base: c.base, base_inventory, options: c.options.filter((o) => o !== c.base && !(o === "inventory" && base_inventory)) };
};
export const setContentsBase = (c, base) => ({ ...c, base, options: c.options.filter((o) => o !== base) });
export const toggleContentsOption = (c, o) => ({ ...c, options: c.options.includes(o) ? c.options.filter((x) => x !== o) : [...c.options, o] });
export const hasContents = (p) => { const c = contentsOf(p); return !!(c.base || c.base_inventory || c.options.length); };
export const contentsAliases = (c) => ({
  contents_packout: isMethod(c.base),
  contents_inventory: c.base_inventory ? "included" : c.options.includes("inventory") || c.options.includes("offsite") ? "optional" : false,
  contents_storage: c.base === "offsite" ? "offsite" : isMethod(c.base) ? "onsite" : "none",
});
export const wasteOf = (p) => (p?.waste_method !== undefined && p?.waste_method !== null
  ? (WASTE_METHODS.some((w) => w.value === p.waste_method) ? p.waste_method : "")
  : p?.skip_bin ? "skip" : "");
// Legacy property keys carried invisibly so an old job NEVER silently loses a quantity on
// re-export. Unit counts cannot be converted to markers (no positions) and drying-mat UNITS
// cannot be converted to m² — so they ride along, export under equipment.legacy_* with a loud
// flag, and disappear only when Jordan places the markers / enters the m² himself.
export const LEGACY_EQUIP_KEYS = ["afd_units", "dehum_units", "drymatic_units", "ac_split_units", "drying_mat_units", "drying_mat_days"];
export function migrateProperty(p) {
  const out = { ...DEFAULT_PROPERTY };
  for (const k of Object.keys(DEFAULT_PROPERTY)) if (p && p[k] != null) out[k] = p[k];
  // v8.3 — old contents ticks and the old Skip bin tick become the new choices; a mapped contents
  // choice is flagged until Jordan confirms it.
  if (p && !p.contents) {
    out.contents = contentsStored(p);
    out.contents_mapped = !!(out.contents.base || out.contents.base_inventory || out.contents.options.length);
  } else out.contents = contentsStored(out);
  if (p && p.waste_method === undefined) out.waste_method = wasteOf(p);
  // v4.x adf_* -> afd_* (days only now; the unit count folds into the legacy ride-along)
  if (out.afd_days === "" && p?.adf_days != null && p.adf_days !== "") out.afd_days = p.adf_days;
  for (const k of LEGACY_EQUIP_KEYS) {
    const v = p?.[k] ?? (k === "afd_units" ? p?.adf_units : undefined);
    if (v != null && v !== "" && parseFloat(v) > 0) out[`legacy_${k}`] = v;
  }
  return out;
}

// ---------- v7.0 item 1 (CO 2026-08-27) — floor covering on floor-strip shapes ----------
// Every floor-strip shape carries the SPECIFIC covering (floorCov, the `value` below); the
// export maps it to the 3-class enum quantify_quote.py already consumes UNCHANGED via `cls`.
// "carpet/lino — direct stuck" maps to carpet_direct_stuck (the CO's "hard" parenthetical also
// mentions lino-direct-stuck — resolved in favour of the detail option's own mapping; logged).
// "" = not yet selected -> FLOOR_COVERING_NOT_SET flag (kills the standing quantify CONFIRM
// only when a value is actually chosen, never by defaulting).
export const FLOOR_COVERINGS = [
  { value: "carpet_underlay",     label: "Carpet — underlay & smooth edge", cls: "carpet" },
  { value: "carpet_direct_stuck", label: "Carpet/lino — direct stuck",      cls: "carpet_direct_stuck" },
  { value: "tiles",               label: "Tiles",                            cls: "hard" },
  { value: "floorboards",         label: "Floorboards",                      cls: "hard" },
  { value: "other",               label: "Other",                            cls: "hard" },
];
export const floorCovById = (v) => FLOOR_COVERINGS.find((c) => c.value === v);

// ---------- v7.0 item 8 (CO 2026-08-27) — equipment as per-room draggable markers ----------
// Point markers placed on the plan (fixed SCREEN size, not drawn shapes), room-assigned and
// floor-tagged exactly like shapes. They replace the property-level UNIT-COUNT boxes; the
// property-level ×days inputs are KEPT (equipment duration is job-level — CO silent, logged).
// exportKey is the per-room field name AND the property-level total name; legacyAlias keeps the
// old property key alive as a derived total so pre-update consumers keep reading a number.
export const MARKER_KINDS = [
  { id: "split_ac_decon_insitu", label: "Split AC decon (in-situ)",          exportKey: "split_ac_decon_insitu_count", legacyAlias: "ac_split_units" },
  { id: "split_ac_decommission", label: "Split AC decommission + decon",     exportKey: "split_ac_decommission_count" },
  { id: "afd",                   label: "AFD (air filtration device)",       exportKey: "afd_count",                   legacyAlias: "afd_units" },
  { id: "dehumidifier",          label: "Dehumidifier",                      exportKey: "dehumidifier_count",          legacyAlias: "dehum_units" },
  { id: "drymatic_boost",        label: "Drymatic boost",                    exportKey: "drymatic_boost_count",        legacyAlias: "drymatic_units", hasHeatMats: true },
  // v7.8 item 7 (Jordan 6 Nov 2026, BMLJ00559) — a disused window-type unit is contained in situ under
  // the room's containment: no cost, no quote line. Exported as a COUNT only (window_ac_count, per room
  // and property total, beside the split AC counts); quantify emits no price line for it.
  { id: "window_ac",             label: "Window-type AC (contained in situ)", exportKey: "window_ac_count" },
];
export const markerKindById = (id) => MARKER_KINDS.find((k) => k.id === id);

// ---------- v7.8 item 3 — assessment findings (Jordan 9 Oct 2026) ----------
// Point markers like equipment, placed from their own left-bar section. They record WHERE an
// assessment finding sits; they are NEVER equipment, never counted in equipment totals and never
// priced. Exported as the top-level `findings` array [{kind, room, floor, x, y}] (x, y = plan px on
// that floor). markup_export_check.py X6 compares them with the report (WARN only).
export const FINDING_KINDS = [
  { id: "finding_moisture",        label: "Elevated material moisture" },
  { id: "finding_fungal_room_air", label: "Elevated fungal sample: room air" },
  { id: "finding_fungal_cavity",   label: "Elevated fungal sample: cavity" },
  { id: "finding_fungal_surface",  label: "Elevated fungal sample: surface" },
  { id: "finding_thermal",         label: "Thermal anomaly" },
  // v7.11 (Jordan 10 Dec 2026 request, ruled 11 Dec, PA-2026-12-11-06)
  { id: "finding_water_damage",    label: "Visible water damage" },
  { id: "finding_mould_growth",    label: "Visible mould growth" },
];
export const findingKindById = (id) => FINDING_KINDS.find((k) => k.id === id);

// ---------- v7.8 item 6 — containment method (price list containment_tape_seal_each, CONT7) ----------
// A barrier is a zip wall (default), a containment wall with NO ZIP (v8.1, Jordan 23 Dec 2026), or an airtight
// TAPE SEAL: a door taped shut that is not a thoroughfare, so no wall goes up. Stored on the shape as
// containMethod; absent = zip wall, so every existing job reads exactly as before.
export const CONTAIN_METHODS = [
  { value: "zip_wall",  label: "Zip wall" },
  { value: "no_zip",    label: "Wall with no zip" },
  { value: "tape_seal", label: "Tape seal (door, not a thoroughfare)" },
  { value: "diffuser_seal", label: "Diffuser tape seal (ducted AC)" },   // v8.4
];
export const containMethodOf = (s) => (CONTAIN_METHODS.some((m) => m.value === s?.containMethod) ? s.containMethod : "zip_wall");
// canvas and scope-image dash pattern per method, in units of the line's own scale; zip wall is solid
export const CONTAIN_DASH = { zip_wall: null, no_zip: [8, 3], tape_seal: [2, 4], diffuser_seal: [6, 2, 2, 2] };

// ---------- v7.8 item 10(b) — a room name with an unclosed bracket ----------
// BMLJ00831 exported "Living Room (N": the name was STORED cut (the PROJECT file held the same text),
// so no export code truncates names; the app now says so live instead of letting it reach the quote.
export const nameHasUnclosedBracket = (n) => {
  const s = String(n || "");
  return (s.match(/\(/g) || []).length > (s.match(/\)/g) || []).length;
};

// ---------- v5.0 multi-floor data model (phase 1) ----------
// FLAT ARRAYS WITH A FLOOR TAG, never nested floors. rooms[] and shapes[] stay single flat
// arrays and each carries a floorId, so roomRows(), buildExport(), qtyOf() and the whole
// union / netting / perimeter geometry corrected in v4.1-v4.2 keep operating on exactly the
// array shape they always have. Nesting would have rewritten that geometry, which is the
// one thing this cycle is protecting.
//
// NO AUTO-NAMING, NO AUTO-CREATION (Jordan ruling 26 Jul 2026). A migrated or newly created
// floor gets an EMPTY label. Floor labelling conventions vary per job (G/GF/L1 vs L1/L2), so
// any label the app invents is a defect. Jordan types it.
export const FIRST_FLOOR_ID = "f1";
export const newFloor = (id) => ({ id, name: "", calLine: null, scale: null, imgW: 0, imgH: 0 });

// In-memory migration of a v4.x record (a stored IndexedDB job OR an imported project file)
// to the floor-tagged shape. NEVER writes back to storage — the caller decides when to
// persist, so opening a v4.x job and exporting without saving leaves the record untouched.
export function migrateFloors(d) {
  if (Array.isArray(d.floors) && d.floors.length) {
    const floors = d.floors.map((f) => ({ ...newFloor(f.id), ...f }));
    const fb = floors[0].id;
    return {
      floors,
      rooms: (d.rooms || []).map((r) => ({ ...r, floorId: r.floorId ?? fb })),
      shapes: (d.shapes || []).map((s) => ({ ...s, floorId: s.floorId ?? fb })),
      markers: (d.markers || []).map((m) => ({ ...m, floorId: m.floorId ?? fb })),   // v7.0 — pre-v7 records have none
    };
  }
  // v4.x flat record -> one implicit floor carrying that job's calibration + image size.
  const f = { ...newFloor(FIRST_FLOOR_ID), calLine: d.calLine || null, scale: d.scale ?? null,
              imgW: d.imgW || 0, imgH: d.imgH || 0 };
  return {
    floors: [f],
    rooms: (d.rooms || []).map((r) => ({ ...r, floorId: FIRST_FLOOR_ID })),
    shapes: (d.shapes || []).map((s) => ({ ...s, floorId: FIRST_FLOOR_ID })),
    markers: (d.markers || []).map((m) => ({ ...m, floorId: FIRST_FLOOR_ID })),
  };
}

// A parsed `bml-markup-project` file (any version, v2.1 onwards) -> the job state the editor
// holds. In-memory only; used by the editor's Import AND by the headless re-export, so both
// read a PROJECT file identically.
export function migrateProjectFile(d) {
  // v3.1: legacy full_strip shapes convert to floor_strip (overlay ceiling separately);
  // legacy wall_strip lines without a height default to "full" (room ceiling height).
  let convertedFullStrip = false;
  const shapes = (d.shapes || []).map((s) => {
    let out = s;
    if (out.cat === "full_strip") { out = { ...out, cat: "floor_strip" }; convertedFullStrip = true; }
    if (out.cat === "wall_strip" && out.hgt == null) out = { ...out, hgt: "full" };
    return out;
  });
  // v5.0 — same in-memory migration as openJob; a v2/v3/v4 project file becomes one floor.
  // v2.1 files embed the image and record its size only on img.{w,h}
  const mig = migrateFloors({ ...d, shapes, imgW: d.imgW || d.img?.w || 0, imgH: d.imgH || d.img?.h || 0 });
  const activeFloor = d.activeFloor && mig.floors.some((f) => f.id === d.activeFloor) ? d.activeFloor : mig.floors[0].id;
  return { ...mig, activeFloor, jobName: d.jobName || "", property: migrateProperty(d.property), convertedFullStrip };
}

// ---------- v7.5 item 8 — re-export quantities from a PROJECT file ----------
// The PROJECT file is the durable record; this turns it back into a quantities export without
// anyone redrawing. RECOMPUTED through the same migration + makeQuantities().buildExport() path as
// a live export — never copied from anything stored — so it carries the current version's keys.
// Refuses (throws, naming what is missing) rather than write a partial file when a floor that
// carries markup has no calibration, or no plan behind it. PROJECT files are markup-only by design
// since v2.3 (image_embedded:false), so "plan present" means an embedded image OR the recorded plan
// size the markup was drawn against (floors[].imgW/imgH, or the top-level imgW/imgH on
// single-floor files) — the quantities themselves depend only on the calibration.
export class ReexportError extends Error {}
export function reexportFromProject(raw) {
  let d;
  try { d = typeof raw === "string" ? JSON.parse(raw) : raw; } catch { throw new ReexportError("Not valid JSON — pick a *_markup_PROJECT.json file."); }
  if (!d || d.format !== "bml-markup-project") throw new ReexportError('Not a BML markup PROJECT file (format is not "bml-markup-project").');
  const state = migrateProjectFile(d);
  const hasMarkup = (fid) => state.shapes.some((s) => s.floorId === fid) || state.markers.some((m) => m.floorId === fid) || state.rooms.some((r) => r.floorId === fid);
  const embedded = !!d.img?.src;
  const problems = [];
  if (!state.shapes.length && !state.markers.length) problems.push("the file contains no markup (no shapes or markers)");
  state.floors.forEach((f, i) => {
    if (!hasMarkup(f.id)) return;
    const label = f.name?.trim() ? `floor "${f.name.trim()}"` : `floor ${i + 1} (unlabelled)`;
    if (!f.scale) problems.push(`${label} has markup but NO CALIBRATION`);
    if (!embedded && !(f.imgW > 0 && f.imgH > 0)) problems.push(`${label} has markup but NO PLAN IMAGE (none embedded and no recorded plan size)`);
  });
  if (problems.length) throw new ReexportError(`Cannot re-export — ${problems.join("; ")}. No file was written.`);
  const exp = makeQuantities(state).buildExport({ reexportedFromProject: true, projectSavedAt: d.savedAt || null });
  return { exp, state };
}

// v7.5 item 4 — draw-end guard. Its ONLY purpose is to swallow accidental clicks (a click with a
// draw tool produces a zero / sub-pixel drag). v7.4 used 4 RAW IMAGE px for every type, which on a
// typical plan (~14 mm/px) silently discarded any shape under ~55 mm wide — thin contingent strips
// vanished on mouse-up. Now: a CONTINGENT shape persists whenever both dimensions are > 0 (no
// minimum at all); every other type is discarded only when a dimension is under 1 SCREEN px at the
// current zoom, which is exactly what a click produces.
export const CLICK_GUARD_SCREEN_PX = 1;

// ---------- area shapes (v8.0) ----------
// An area is drawn either as a rect {x, y, w, h, rot?} or, point by point, as a closed many-sided
// shape {type: "poly", pts: [{x, y}, ...]}. Everything that needs a size asks these helpers, so a
// rect is computed with exactly the expressions it always was.
export const isArea = (s) => s?.type === "rect" || s?.type === "poly";
export const polyAreaPx = (pts) => { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p.x * q.y - q.x * p.y; } return Math.abs(a) / 2; };
export const polyPerimPx = (pts) => pts.reduce((a, p, i) => { const q = pts[(i + 1) % pts.length]; return a + Math.hypot(q.x - p.x, q.y - p.y); }, 0);
export const areaPxOf = (s) => (s.type === "poly" ? polyAreaPx(s.pts) : s.w * s.h);
export const perimPxOf = (s) => (s.type === "poly" ? polyPerimPx(s.pts) : 2 * (s.w + s.h));
// the two plan dimensions: a rect's own sides; for a many-sided shape, the box it fits in
export const sidesPxOf = (s) => {
  if (s.type !== "poly") return [s.w, s.h];
  const xs = s.pts.map((q) => q.x), ys = s.pts.map((q) => q.y);
  return [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
};
const outlineOf = (s) => (s.type === "poly" ? { pts: s.pts } : { x: s.x, y: s.y, w: s.w, h: s.h, rot: s.rot });

export const keepDrawnShape = (s, zoom) => {
  if (!s) return false;
  if (s.type === "poly") return s.pts.length >= 3 && polyAreaPx(s.pts) > 0 && sidesPxOf(s).every((d) => d >= CLICK_GUARD_SCREEN_PX / zoom);
  if (s.type === "rect" && s.cat === "contingent") return s.w > 0 && s.h > 0;
  const min = CLICK_GUARD_SCREEN_PX / zoom;   // image px
  return s.type === "rect" ? (s.w >= min && s.h >= min) : Math.hypot(s.x2 - s.x1, s.y2 - s.y1) >= min;
};

export const APP_VERSION = "v8.4";   // feeds the UI footer, export `source` and the scope-image footer

// ---------- edge snapping (v4.2) ----------
// Shapes drawn by hand to visually abut are never numerically coincident. Measured on the real
// BMLJ00685 garage markup: 12.9 mm and 19.3 mm between edges that are plainly the same wall.
// A strict union therefore treats them as separate islands and KEEPS the internal wall that the
// union exists to remove. So: cluster near-coincident edge coordinates onto a shared value
// FIRST, then union. SNAP_PX is in raw plan px; at a typical calibration that is ~25 mm, which
// is below drawing precision but well above pixel noise.
export const SNAP_PX = 3;
export function snapRects(rects) {
  const axisMap = (vals) => {
    const sorted = [...new Set(vals)].sort((a, b) => a - b);
    const m = new Map();
    let rep = sorted[0];
    for (const v of sorted) { if (v - rep > SNAP_PX) rep = v; m.set(v, rep); }
    return m;
  };
  const xm = axisMap(rects.flatMap((r) => [r.x, r.x + r.w]));
  const ym = axisMap(rects.flatMap((r) => [r.y, r.y + r.h]));
  return rects.map((r) => {
    const x0 = xm.get(r.x), x1 = xm.get(r.x + r.w);
    const y0 = ym.get(r.y), y1 = ym.get(r.y + r.h);
    return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
  });
}

// ---------- turned rects (v8.0) ----------
// A rect may carry `rot`, degrees clockwise about its own centre; {x, y, w, h} is the box before
// the turn. Area and perimeter do not change when a whole drawing is turned, so:
//   - no rect turned: the rects pass straight through, untouched (every job before v8.0);
//   - every rect at the same angle, give or take quarter turns (an angled wing drawn at one angle):
//     the group is turned back upright and the exact snapped union below runs as usual;
//   - mixed angles: null, and the caller unions the real outlines (polyUnion below).
export const ROT_SAME_DEG = 0.05;
const rotOfRect = (r) => (Number.isFinite(r.rot) ? ((r.rot % 360) + 360) % 360 : 0);
export function uprightRects(rects) {
  if (rects.some((r) => r.pts)) return null;   // a many-sided shape in the group: union the real outlines
  if (!rects.some((r) => rotOfRect(r))) return rects;
  const mod90 = (a) => ((a % 90) + 90) % 90;
  const th = mod90(rotOfRect(rects[0]));
  const off = (r) => { const d = Math.abs(mod90(rotOfRect(r)) - th); return Math.min(d, 90 - d); };
  if (rects.some((r) => off(r) > ROT_SAME_DEG)) return null;
  const a = -th * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a);
  return rects.map((r) => {
    const quarter = Math.round((rotOfRect(r) - th) / 90) % 2 !== 0;
    const w = quarter ? r.h : r.w, h = quarter ? r.w : r.h;
    const cx0 = r.x + r.w / 2, cy0 = r.y + r.h / 2;
    const cx = th ? cx0 * cs - cy0 * sn : cx0, cy = th ? cx0 * sn + cy0 * cs : cy0;
    return { x: cx - w / 2, y: cy - h / 2, w, h };
  });
}
const cornersOfRect = (r) => {
  const a = rotOfRect(r) * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a), cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  return [[-r.w / 2, -r.h / 2], [r.w / 2, -r.h / 2], [r.w / 2, r.h / 2], [-r.w / 2, r.h / 2]].map(([dx, dy]) => ({ x: cx + dx * cs - dy * sn, y: cy + dx * sn + dy * cs }));
};
// Union of rects at MIXED angles and of many-sided shapes (which may be concave), from their real outlines. Area is exact: the plane is cut into
// horizontal strips at every corner and every crossing, and inside a strip no two edges cross, so
// the covered width at the strip's middle times its height is the covered area. Perimeter keeps
// each piece of each outline that is not inside another rect. Edges within SNAP_PX of each other
// count as the same wall, as snapRects does for upright rects: two rects drawn to abut lose the
// wall between them, and an edge two rects share on the outside is counted once.
export function polyUnion(rects) {
  const polys = rects.filter((r) => (r.pts ? r.pts.length >= 3 && polyAreaPx(r.pts) > 0 : r.w > 0 && r.h > 0)).map((r) => r.pts || cornersOfRect(r));
  if (!polys.length) return { area: 0, perimeter: 0 };
  const edges = polys.map((P) => P.map((a, k) => ({ a, b: P[(k + 1) % P.length] })));
  const cross = (e, f) => {   // parameter along e where it crosses f, or null
    const rx = e.b.x - e.a.x, ry = e.b.y - e.a.y, sx = f.b.x - f.a.x, sy = f.b.y - f.a.y, den = rx * sy - ry * sx;
    if (Math.abs(den) < 1e-9) return null;
    const t = ((f.a.x - e.a.x) * sy - (f.a.y - e.a.y) * sx) / den, u = ((f.a.x - e.a.x) * ry - (f.a.y - e.a.y) * rx) / den;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
  };
  // ---- area ----
  const ys = new Set(polys.flat().map((p) => p.y));
  for (let i = 0; i < edges.length; i++) for (let j = i + 1; j < edges.length; j++)
    for (const e of edges[i]) for (const f of edges[j]) { const t = cross(e, f); if (t != null) ys.add(e.a.y + t * (e.b.y - e.a.y)); }
  const yl = [...ys].sort((a, b) => a - b);
  let area = 0;
  for (let k = 0; k < yl.length - 1; k++) {
    const y0 = yl[k], y1 = yl[k + 1], ym = (y0 + y1) / 2;
    if (y1 - y0 <= 0) continue;
    const spans = [];
    for (const E of edges) {
      const xs = [];
      for (const e of E) if ((e.a.y - ym) * (e.b.y - ym) < 0) xs.push(e.a.x + (ym - e.a.y) / (e.b.y - e.a.y) * (e.b.x - e.a.x));
      xs.sort((a, b) => a - b);   // a concave outline crosses the strip more than twice: inside between each pair
      for (let q = 0; q + 1 < xs.length; q += 2) spans.push([xs[q], xs[q + 1]]);
    }
    spans.sort((a, b) => a[0] - b[0]);
    let covered = 0, end = -Infinity;
    for (const [a, b] of spans) { if (b <= end) continue; covered += b - Math.max(a, end); end = b; }
    area += covered * (y1 - y0);
  }
  // ---- perimeter ----
  const tol = SNAP_PX;
  const distToEdge = (p, e) => {
    const dx = e.b.x - e.a.x, dy = e.b.y - e.a.y, l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((p.x - e.a.x) * dx + (p.y - e.a.y) * dy) / l2)) : 0;
    return Math.hypot(p.x - (e.a.x + t * dx), p.y - (e.a.y + t * dy));
  };
  const inside = (p, j) => { let c = false; for (const e of edges[j]) if ((e.a.y > p.y) !== (e.b.y > p.y) && p.x < e.a.x + (p.y - e.a.y) / (e.b.y - e.a.y) * (e.b.x - e.a.x)) c = !c; return c; };
  const nearEdge = (p, j) => edges[j].some((e) => distToEdge(p, e) <= tol);
  const signed = (P) => P.reduce((a, p, k) => { const q = P[(k + 1) % P.length]; return a + p.x * q.y - q.x * p.y; }, 0);
  let perimeter = 0;
  for (let i = 0; i < edges.length; i++) {
    const turnsRight = signed(polys[i]) > 0;   // which side of each edge is outside
    for (const e of edges[i]) {
      const len = Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y);
      if (!len) continue;
      const ux = (e.b.x - e.a.x) / len, uy = (e.b.y - e.a.y) / len;
      const nx = turnsRight ? uy : -uy, ny = turnsRight ? -ux : ux;   // unit normal pointing OUT of shape i
      const ts = [0, 1];
      for (let j = 0; j < edges.length; j++) {
        if (j === i) continue;
        for (const f of edges[j]) { const t = cross(e, f); if (t != null) ts.push(t); }
        // where another rect's corner sits on this edge, so an edge that runs alongside is split there
        for (const q of polys[j]) { const t = ((q.x - e.a.x) * ux + (q.y - e.a.y) * uy) / len; if (t > 0 && t < 1 && distToEdge(q, e) <= tol) ts.push(t); }
      }
      ts.sort((a, b) => a - b);
      for (let k = 0; k < ts.length - 1; k++) {
        const t0 = ts[k], t1 = ts[k + 1];
        if (t1 - t0 <= 1e-12) continue;
        const tm = (t0 + t1) / 2, m = { x: e.a.x + tm * (e.b.x - e.a.x), y: e.a.y + tm * (e.b.y - e.a.y) };
        const probe = { x: m.x + nx * 2 * tol, y: m.y + ny * 2 * tol };
        let keep = true;
        for (let j = 0; j < edges.length && keep; j++) {
          if (j === i) continue;
          if (nearEdge(m, j)) { if (inside(probe, j) || j < i) keep = false; }   // the same wall: gone if j lies beyond it, else counted once
          else if (inside(m, j)) keep = false;
        }
        if (keep) perimeter += (t1 - t0) * len;
      }
    }
  }
  return { area, perimeter };
}

// ---------- rectangle union PERIMETER (v4.1 — geometry fix) ----------
// The wall component of a room's surface is perimeter x height, NOT area x height. Summing
// area*H treated the footprint number as if it were a perimeter, which is only true when
// L*W == 2*(L+W) (a 4x4 m room). Small rooms were UNDER-read (1x1: -62%), large rooms
// OVER-read (10x10: +49%). Exact for axis-aligned rects: compress coordinates, mark filled
// cells, and count the boundary edges between a filled cell and empty space.
export function unionPerimeterPx(turnedRects) {
  if (!turnedRects.length) return 0;
  const rawRects = uprightRects(turnedRects);
  if (!rawRects) return turnedRects.length === 1 && turnedRects[0].pts ? polyPerimPx(turnedRects[0].pts) : polyUnion(turnedRects).perimeter;
  const rects = snapRects(rawRects);
  const xs = [...new Set(rects.flatMap((r) => [r.x, r.x + r.w]))].sort((a, b) => a - b);
  const ys = [...new Set(rects.flatMap((r) => [r.y, r.y + r.h]))].sort((a, b) => a - b);
  const nx = xs.length - 1, ny = ys.length - 1;
  if (nx <= 0 || ny <= 0) return 0;
  const filled = (i, j) => {
    if (i < 0 || j < 0 || i >= nx || j >= ny) return false;
    const cx = (xs[i] + xs[i + 1]) / 2, cy = (ys[j] + ys[j + 1]) / 2;
    return rects.some((r) => cx > r.x && cx < r.x + r.w && cy > r.y && cy < r.y + r.h);
  };
  let per = 0;
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < ny; j++) {
      if (!filled(i, j)) continue;
      const w = xs[i + 1] - xs[i], h = ys[j + 1] - ys[j];
      if (!filled(i, j - 1)) per += w;   // top edge exposed
      if (!filled(i, j + 1)) per += w;   // bottom
      if (!filled(i - 1, j)) per += h;   // left
      if (!filled(i + 1, j)) per += h;   // right
    }
  }
  return per;
}

// ---------- rectangle union area (D1.2 — overlap/abutment netting) ----------
// Coordinate-compression sweep in raw px space (scale is uniform, so unioning in px then
// squaring the scale afterward is equivalent and avoids per-rect conversions). Overlapping
// C2 shapes must never have their overlap counted twice; abutting shapes sum exactly.
export function unionAreaPx(turnedRects) {
  const rawRects = uprightRects(turnedRects);
  if (!rawRects) return turnedRects.length === 1 && turnedRects[0].pts ? polyAreaPx(turnedRects[0].pts) : polyUnion(turnedRects).area;
  const rects = snapRects(rawRects);   // v4.2 — same snapped geometry as the perimeter
  if (!rects.length) return 0;
  if (rects.length === 1) return rects[0].w * rects[0].h;
  const xs = [...new Set(rects.flatMap((r) => [r.x, r.x + r.w]))].sort((a, b) => a - b);
  const ys = [...new Set(rects.flatMap((r) => [r.y, r.y + r.h]))].sort((a, b) => a - b);
  let area = 0;
  for (let i = 0; i < xs.length - 1; i++) {
    const x0 = xs[i], x1 = xs[i + 1], dx = x1 - x0;
    if (dx <= 0) continue;
    const cx = (x0 + x1) / 2;
    for (let j = 0; j < ys.length - 1; j++) {
      const y0 = ys[j], y1 = ys[j + 1], dy = y1 - y0;
      if (dy <= 0) continue;
      const cy = (y0 + y1) / 2;
      if (rects.some((r) => cx > r.x && cx < r.x + r.w && cy > r.y && cy < r.y + r.h)) area += dx * dy;
    }
  }
  return area;
}

// All per-job quantity maths. `state` is the job exactly as the editor holds it.
export function makeQuantities({ jobName = "", rooms = [], shapes = [], markers = [], floors = [], activeFloor = null, property = DEFAULT_PROPERTY }) {
  // The ACTIVE floor's calibration feeds only the legacy top-level `calibration` block; every
  // quantity goes through scaleOf(shape) (the floor the shape was drawn on).
  const activeFloorRec = floors.find((f) => f.id === activeFloor) || floors[0] || null;
  const calLine = activeFloorRec?.calLine ?? null;
  const scale = activeFloorRec?.scale ?? null;
  const calPx = calLine ? Math.hypot(calLine.x2 - calLine.x1, calLine.y2 - calLine.y1) : 0;
  const scaleOfFloor = (floorId) => floors.find((f) => f.id === floorId)?.scale ?? null;
  const scaleOf = (s) => scaleOfFloor(s?.floorId ?? activeFloor);

  // ---------- quantities ----------
  const fmt = (v, d = 2) => v.toLocaleString("en-AU", { minimumFractionDigits: d, maximumFractionDigits: d });
  const chOf = (room) => parseFloat(room?.ch) || 2.4; // room.ch is stored as a raw string (decimal-entry fix, v3.2)
  const roomCH = (roomId) => chOf(rooms.find((r) => r.id === roomId));
  const wallEffHeight = (s) => (s.hgt === "full" || s.hgt == null ? roomCH(s.room) : s.hgt);
  // v7.5 item 3 — a wall-strip line carries cavity insulation removal (never on skirting-only)
  const wallInsulationOn = (s) => s.cat === "wall_strip" && !!s.insulationRemoval && !s.skirtingOnly;
  const lenOf = (s) => Math.hypot(s.x2 - s.x1, s.y2 - s.y1) * (scaleOf(s) || 0); // m, at THIS shape's floor scale
  // v4.0 — cabinetry FACE area. Cabinetry is priced on the VERTICAL FACE it presents, never on
  // its plan footprint: a 2.4 m full-height unit and a 0.9 m base unit with identical footprints
  // are not the same job. face = perimeter x height (Jordan ruling, 26 Jul 2026 — supersedes the
  // footprint/depth-ratio method). Height comes from the shape's own selector (s.cabH), so it is
  // chosen in the app and computed BEFORE export.
  const cabHOf = (s) => parseFloat(s.cabH) || null;
  // v7.9 item 15b — the run of a contingent wall strip is the rect's LONG side (m)
  const contWallLenOf = (s) => Math.max(...sidesPxOf(s).map(Math.abs)) * (scaleOf(s) || 0);
  const contThin = (s) => s.cat === "contingent" && isArea(s) && Math.min(...sidesPxOf(s).map(Math.abs)) * (scaleOf(s) || 0) < CONT_THIN_M;
  // v8.0 — the dimensions an export row and a working string show for one area shape. A rect is
  // w × l as always; a many-sided shape has no two sides to multiply, so it shows its side count
  // and area, and its row carries `sides` (w and l are then the box it fits in).
  const isPoly = (s) => s.type === "poly";
  const wlOf = (s, sc) => { const [a, b] = sidesPxOf(s); return { w: round2(a * sc), l: round2(b * sc), ...(isPoly(s) ? { sides: s.pts.length } : {}) }; };
  const dimTxt = (s, sc) => (isPoly(s) ? `(${s.pts.length}-sided ${round2(areaPxOf(s) * sc * sc)} m²)` : `(${round2(s.w * sc)}×${round2(s.h * sc)})`);      // null = not yet selected
  const cabFaceOf = (s) => {
    const sc = scaleOf(s);
    if (!sc) return 0;
    const h = cabHOf(s); if (!h) return 0;               // unset height -> 0 + a hard validation flag
    if (isPoly(s)) return perimPxOf(s) * sc * h + areaPxOf(s) * sc * sc;   // v8.0 — same rule on the real outline
    const Lm = s.w * sc, Wm = s.h * sc;
    // v4.1 (Jordan ruling 26 Jul): face = vertical wrap + TOP. The top is a real removed/cleaned
    // surface. Base is excluded (sits on the floor). Shelves, drawers and carcass divisions are
    // still excluded — this stays a deliberately CONSERVATIVE convention, not a true surface total.
    return 2 * (Lm + Wm) * h + Lm * Wm;                  // perimeter x height + top
  };
  // Primary priced quantity per shape. v4.0: condition2 returns its FOOTPRINT only — the surface
  // factor is applied ONCE per room after all shape footprints are combined (see roomRows).
  // Computing a surface per shape gave every shape its own perimeter and FABRICATED internal walls
  // that do not physically exist, inflating decon on every multi-shape room (BMLJ00685 A2).
  const qtyOf = (s) => {
    const sc = scaleOf(s);
    if (!sc) return null;
    if (isArea(s)) {
      const area = areaPxOf(s) * sc * sc;
      if (s.cat === "cabinetry") return cabFaceOf(s);     // FACE m², not footprint
      // v7.9 item 15b (BMLJ00849) — a contingent strip ticked "On wall" is a FULL-HEIGHT wall area:
      // its long side x the room ceiling height, never its plan area. Explicit tick only, never inferred.
      if (s.cat === "contingent" && s.onWall) return contWallLenOf(s) * roomCH(s.room);
      return area;                                       // condition2 -> footprint (combined later)
    }
    const len = lenOf(s);
    if (s.cat === "wall_strip") return s.skirtingOnly ? 0 : len * wallEffHeight(s);
    return len;
  };
  const shapeLabel = (s) => {
    const sc = scaleOf(s);
    if (!sc) return "no scale";
    if (s.cat === "containment") return `${fmt(lenOf(s))} m${({ tape_seal: " tape seal", no_zip: " no zip", diffuser_seal: " diffuser seal" })[containMethodOf(s)] || ""}`;   // v7.5 item 5 — eyeball the > 1.5 m cut; v7.8 method
    if (s.cat === "wall_strip" && s.skirtingOnly) return `${fmt(lenOf(s))} m skirting`;
    const q = qtyOf(s);
    if (isPoly(s)) {   // v8.0
      if (s.cat === "cabinetry") return cabHOf(s) ? `${s.pts.length}-sided, h=${fmt(cabHOf(s), 2)} = ${fmt(q)} m² face` : `${s.pts.length}-sided — set height ⚠`;
      if (s.cat === "contingent" && s.onWall) return `${fmt(contWallLenOf(s))}×${fmt(roomCH(s.room))} m wall = ${fmt(q)} m²`;
      return `${s.pts.length}-sided = ${fmt(q)} m²${s.cat === "condition2" ? (s.c2Surfaces === "ceiling" || s.c2Surfaces === "floor" ? ` ${s.c2Surfaces} only` : " fp") : ""}`;
    }
    if (s.cat === "cabinetry") {
      const L = s.w * sc, W = s.h * sc, h = cabHOf(s);
      if (!h) return `${fmt(L)}×${fmt(W)} m — set height ⚠`;
      return `${fmt(L)}×${fmt(W)} m, h=${fmt(h, 2)} = ${fmt(q)} m² face`;
    }
    if (s.cat === "contingent" && s.onWall) return `${fmt(contWallLenOf(s))}×${fmt(roomCH(s.room))} m wall = ${fmt(q)} m²`;
    if (s.type === "rect") {
      const L = s.w * sc, W = s.h * sc;
      return s.cat === "condition2" ? `${fmt(L)}×${fmt(W)} m = ${fmt(q)} m² ${s.c2Surfaces === "ceiling" || s.c2Surfaces === "floor" ? `${s.c2Surfaces} only` : "fp"}` : `${fmt(L)}×${fmt(W)} m = ${fmt(q)} m²`;
    }
    if (s.cat === "wall_strip") {
      const len = lenOf(s), ch = wallEffHeight(s);
      return `${fmt(len)}×${fmt(ch)} m = ${fmt(q)} m²${wallInsulationOn(s) ? " + cavity insulation" : ""}`;
    }
    return `${fmt(q)} m`;
  };
  // v8.2 — the walls stripped from both sides, found from the drawing (src/wallPairs.js).
  const wallPairs = () => findWallPairs(shapes, {
    scaleOf, heightOf: wallEffHeight, floorOf: (s) => s.floorId ?? activeFloor,
    roomRank: (s) => { const i = rooms.findIndex((r) => r.id === s.room); return i < 0 ? rooms.length : i; },
  });
  // Per room: m2 of its own wall strip that shares a cavity (taken out of its one-face cavity), m2 of open
  // frame it counts once, and the pairs behind those figures.
  const wallCavityByRoom = () => {
    const out = new Map();
    const nameOf = (id) => rooms.find((r) => r.id === id)?.name || "Unassigned";
    const at = (id) => { const k = rooms.some((r) => r.id === id) ? id : null; if (!out.has(k)) out.set(k, { paired: 0, both: 0, insShared: 0, pairs: [] }); return out.get(k); };
    for (const p of wallPairs().pairs) {
      const frame = round2(p.frameM2), other = p.owner === p.a ? p.b : p.a;
      at(p.a.room).paired += frame;
      at(p.b.room).paired += frame;
      const o = at(p.owner.room);
      o.both += frame;
      // insulation ticked on both faces is one layer in one cavity: the room that counts the cavity keeps it
      if (wallInsulationOn(p.a) && wallInsulationOn(p.b)) at(other.room).insShared += frame;
      o.pairs.push({ with_room: nameOf(other.room), shared_m: round2(p.sharedM), frame_m2: frame, found: p.manual ? "by hand" : "from the drawing" });
    }
    return out;
  };

  const roomRows = () => {
    const cavityByRoom = wallCavityByRoom();
    const ids = [...rooms.map((r) => r.id), null];
    return ids.map((rid) => {
      const room = rooms.find((r) => r.id === rid);
      // property-scope shapes (roof void / floor protection) never belong to a per-room row
      // Property-scope shapes (roof void / floor protection) normally never belong to a per-room
      // row. The ONE exception is roof-void decon drawn inside an explicit VOID ROOM (v5.0): that
      // is the whole point of void-as-room, so it flows through the ordinary per-room pipeline
      // instead of being aggregated job-wide with the other floor's void.
      const isVoid = !!room?.void_type;
      const rs = shapes.filter((s) => (s.room ?? null) === rid &&
        (!catById(s.cat)?.propertyScope || (isVoid && s.cat === "roof_void_decon")));
      if (!room && rs.length === 0) return null;
      // Room-level scale: every shape in a room is measured at that ROOM's floor's scale.
      // Per-shape helpers (qtyOf/lenOf) resolve it themselves; the C2 union and the raw
      // w/l dimension strings below operate on a GROUP of rects and so need one scale.
      // The "Unassigned" pseudo-row has no room and therefore no floor, so it falls back to
      // its first shape's floor — it is a flagged, not-for-pricing row either way.
      const rowScale = (room ? scaleOfFloor(room.floorId) : (rs.length ? scaleOf(rs[0]) : null)) || 0;
      const row = {
        name: room ? room.name : "Unassigned", ch: room ? chOf(room) : 2.4, isUnassigned: !room,
        // v6.0 — chOf() silently defaults a blank/unparseable ceiling height to 2.4, so `ch` is
        // ALWAYS truthy and the D1.6 "C2 drawn with no ceiling height" check could never fire.
        // It had been dead since v4.0. Track whether a height was actually SET, separately from
        // the value used for the maths, so that validation works as intended.
        chSet: room ? (parseFloat(room.ch) > 0) : true,
        plumbIso: room ? !!room.plumbIso : false, elecIso: room ? !!room.elecIso : false,
        // v7.8 item 10(a) — a VOID room offers "circuit board isolation" instead of per-fitting iso
        // (BMLJ00830/00831). Only a void room can carry it; an ordinary room always exports false.
        boardIso: room ? (!!room.void_type && !!room.boardIso) : false,
        // v7.0 item 9 — per-room counts entered on the room row (raw strings, decimal-entry fix idiom)
        elecFittings: room ? (parseFloat(room.elecFittings) || 0) : 0,
        plumbFixtures: room ? (parseFloat(room.plumbFixtures) || 0) : 0,
        counts: {}, wallLinm: 0, corniceLinm: 0, skirtingLinm: 0, any: rs.length > 0,
        roomId: rid,
        floorId: room ? room.floorId : null,
        voidType: room?.void_type || null,
        // a shape whose own floor disagrees with its room's is a data defect, never averaged
        floorMismatch: !!room && rs.some((s) => (s.floorId ?? room.floorId) !== room.floorId),
      };
      // v7.0 item 1 — floor covering, per room, from this room's floor-strip shapes.
      // Every floor-strip shape carries its own floorCov; a room's exported type is the
      // AREA-DOMINANT covering. Mixed coverings and unset shapes are flagged, never guessed.
      {
        const fsShapes = rs.filter((s) => s.cat === "floor_strip");
        const areaByCov = new Map();
        let unset = false;
        for (const s of fsShapes) {
          if (!s.floorCov) { unset = true; continue; }
          areaByCov.set(s.floorCov, (areaByCov.get(s.floorCov) || 0) + (qtyOf(s) || 0));
        }
        const ranked = [...areaByCov.entries()].sort((a, b) => b[1] - a[1]);
        row.floorCovDetail = ranked[0]?.[0] || null;
        row.floorCovClass = row.floorCovDetail ? (floorCovById(row.floorCovDetail)?.cls ?? null) : null;
        // v7.8 item 9 (Jordan 23 Nov 2026, BMLJ00856) — the option's full label rides beside the value,
        // so "carpet_direct_stuck" is read as "Carpet/lino — direct stuck", never as carpet only.
        row.floorCovLabel = row.floorCovDetail ? (floorCovById(row.floorCovDetail)?.label ?? null) : null;
        row.floorStripShapes = fsShapes.map((s) => ({
          ...wlOf(s, scaleOf(s) || 0), m2: round2(qtyOf(s) || 0),
          floor_covering_detail: s.floorCov || null,
          floor_covering_label: s.floorCov ? (floorCovById(s.floorCov)?.label ?? null) : null,
        }));
        row.floorCovMixed = ranked.length > 1;
        row.floorCovUnset = unset && fsShapes.length > 0;
        row.hasFloorStrip = fsShapes.length > 0;
      }
      for (const c of CATS) {
        const cs = rs.filter((s) => s.cat === c.id);
        if (c.id === "containment") {
          row.counts[c.id] = cs.length;
          // v7.5 item 5 — every drawn barrier's LENGTH (the > 1.5 m large-format discriminator),
          // at the barrier's OWN floor calibration. One entry per barrier, always, so
          // len(containment_barriers) == containment_count: an uncalibrated barrier exports
          // length_m null (+ CONTAINMENT_LENGTH_MISSING), never dropped.
          row.barriers = cs.map((s) => ({
            length_m: scaleOf(s) ? round2(lenOf(s)) : null,
            id: s.id,
            floor: floors.find((f) => f.id === (s.floorId ?? activeFloor))?.name || "",
            method: containMethodOf(s),   // v7.8 item 6 — "zip_wall" | "tape_seal"
          }));
          row.tapeSeals = cs.filter((s) => containMethodOf(s) === "tape_seal").length;
          continue;
        }
        if (c.id === "wall_strip") {
          row.counts[c.id] = cs.reduce((a, s) => a + (qtyOf(s) || 0), 0); // m² (0 for skirting-only)
          row.wallLinm = cs.filter((s) => !s.skirtingOnly).reduce((a, s) => a + (lenOf(s) || 0), 0);
          row.corniceLinm = cs.filter((s) => s.cornice && !s.skirtingOnly).reduce((a, s) => a + (lenOf(s) || 0), 0);
          row.skirtingLinm = cs.filter((s) => s.skirtingOnly || s.skirting).reduce((a, s) => a + (lenOf(s) || 0), 0);
          // v4.2 PRODUCTIVITY COUNTS (internal review only - never a client-facing figure and
          // never priced by this app). A long continuous wall strips faster per m2 than several
          // short sections, and every separate run costs a reposition. Counting the RUNS lets the
          // working figures show where that time is going.
          row.wallRuns = cs.filter((s) => !s.skirtingOnly).length;
          row.wallRunAvgLinm = row.wallRuns ? row.wallLinm / row.wallRuns : 0;
          // D1.3 — wall-strip working (per-line length × its own height).
          // v7.5 item 3 — wall-CAVITY insulation removal, per line. Area basis = that line's own
          // m² (length × its removal height). A skirting-only line never opens the cavity, so it
          // is always false there. Summed like wall_strip.m2 itself (no new geometry). Kept OUT of
          // property.insulation_removal, which is the netted roof-void / strip-ceiling (horizontal
          // plane) union with the batts / blown-in split that quantify prices from.
          const insLines = cs.filter(wallInsulationOn);
          const insFaces = insLines.reduce((a, s) => a + (qtyOf(s) || 0), 0);
          row.wallInsulShared = Math.min(round2(cavityByRoom.get(rid)?.insShared || 0), round2(insFaces));
          row.wallInsulM2 = insFaces - row.wallInsulShared;
          row.wallWorking = {
            lines: cs.map((s) => ({ length_m: round2(lenOf(s)), height_m: s.skirtingOnly ? null : round2(wallEffHeight(s)),
              m2: round2(qtyOf(s) || 0), cornice: !!s.cornice, skirting: !!s.skirting, skirtingOnly: !!s.skirtingOnly,
              insulation_removal: wallInsulationOn(s),
            })),
            linm: 0, m2: 0, // filled in after loop once row.wallLinm/counts settle
            working: cs.length
              ? cs.map((s) => s.skirtingOnly ? `${round2(lenOf(s))}m skirting-only` : `${round2(lenOf(s))}×${round2(wallEffHeight(s))}`).join(" + ")
              : "no wall strip drawn",
          };
          continue;
        }
        row.counts[c.id] = cs.reduce((a, s) => a + (qtyOf(s) || 0), 0);
      }
      if (row.wallWorking) {
        row.wallWorking.linm = round2(row.wallLinm);
        row.wallWorking.m2 = round2(row.counts.wall_strip);
        row.wallWorking.working += ` = ${round2(row.counts.wall_strip)} m²`;
        if (row.wallInsulM2 > 0 || row.wallInsulShared > 0) {
          const ins = rs.filter((s) => s.cat === "wall_strip" && wallInsulationOn(s));
          row.wallWorking.working += `; insulation: ${ins.map((s) => `${round2(lenOf(s))}×${round2(wallEffHeight(s))}`).join(" + ")}${row.wallInsulShared ? ` less ${row.wallInsulShared} already counted on the other face` : ""} = ${round2(row.wallInsulM2)} m²`;
        }
      }
      // ---- v4.0 CONDITION 2: UNION footprints per height-group FIRST, apply the factor ONCE
      // per group, then NET. A shape's own height override (D1.5 — stairwell/raked/void) puts
      // it in its own group so it gets its own surface factor instead of averaging into the room.
      // Overlapping/abutting shapes within a group are netted via unionAreaPx (D1.2) — summing
      // raw footprints would double-count any overlap.
      const c2s = rs.filter((s) => s.cat === "condition2");
      const c2Shapes = c2s.map((s) => ({
        s, w: round2(sidesPxOf(s)[0] * rowScale), l: round2(sidesPxOf(s)[1] * rowScale), m2: round2(areaPxOf(s) * rowScale * rowScale), txt: dimTxt(s, rowScale),
        h_override: parseFloat(s.c2H) || null,
        // v8.3 (Jordan 24 Dec 2026) — "ceiling" or "floor": that one surface only, no walls.
        only: s.c2Surfaces === "ceiling" || s.c2Surfaces === "floor" ? s.c2Surfaces : null,
      }));
      const groups = new Map(); // effective height, or the one surface -> shape entries
      c2Shapes.forEach((cs2) => {
        const h = cs2.only || cs2.h_override || row.ch;
        if (!groups.has(h)) groups.set(h, []);
        groups.get(h).push(cs2);
      });
      const hasAll = c2Shapes.some((cs2) => !cs2.only);
      row.c2NeedsHeight = hasAll;
      const groupEntries = [...groups.entries()];
      let c2Footprint = 0, c2Surface = 0, overlapNetted = false;
      const heightGroups = [];
      for (const [h, group] of groupEntries) {
        const rects = group.map((g) => outlineOf(g.s));
        const sumFootprints = group.reduce((a, g) => a + g.m2, 0);
        const unionM2raw = unionAreaPx(rects) * rowScale * rowScale;
        const unionPerimM = unionPerimeterPx(rects) * rowScale;
        const gNetted = round2(unionM2raw) < round2(sumFootprints);
        if (gNetted) overlapNetted = true;
        c2Footprint += unionM2raw;
        if (typeof h === "string") {   // one surface: the area once, no walls, no height
          c2Surface += unionM2raw;
          heightGroups.push({ height: null, surfaces: h, footprint_m2: round2(unionM2raw), perimeter_m: round2(unionPerimM),
            floor_ceiling_m2: round2(unionM2raw), walls_m2: 0,
            surface_m2: round2(unionM2raw), shape_count: group.length, overlap_netted: gNetted });
          continue;
        }
        // v4.1 GEOMETRY: floor + ceiling are AREAS (2 x union area); walls are PERIMETER x height.
        const gSurface = 2 * unionM2raw + unionPerimM * h;
        c2Surface += gSurface;
        heightGroups.push({ height: h, footprint_m2: round2(unionM2raw), perimeter_m: round2(unionPerimM),
          floor_ceiling_m2: round2(2 * unionM2raw), walls_m2: round2(unionPerimM * h),
          surface_m2: round2(gSurface), shape_count: group.length, overlap_netted: gNetted });
      }
      // Only strip off a surface that is being counted comes off it.
      const counted = (k) => hasAll || c2Shapes.some((cs2) => `${cs2.only}_strip` === k);
      const deduct = Object.fromEntries(["wall_strip", "ceiling_strip", "floor_strip"].map((k) => [k, counted(k) ? row.counts[k] || 0 : 0]));
      const c2Deduct = deduct.wall_strip + deduct.ceiling_strip + deduct.floor_strip;
      const c2Net = c2Surface - c2Deduct;
      // D1.3 — the working string must reflect the H actually used per shape. A single group at
      // the room's own ceiling height keeps the original compact form; any height override (D1.5)
      // switches to a per-group breakdown so the string stays hand-reproducible (never claim
      // "×(2+2.4H)" for a shape that was actually costed at a different H).
      const singleRoomGroup = groupEntries.length === 1 && groupEntries[0][0] === row.ch;
      const onlyWords = [...new Set(c2Shapes.map((cs2) => cs2.only))];
      let c2Working;
      if (!c2Shapes.length) {
        c2Working = "no Condition 2 zone drawn";
      } else if (singleRoomGroup) {
        c2Working = `${c2Shapes.map((cs2) => cs2.txt).join("+")}${overlapNetted ? " [overlap netted]" : ""} = ${round2(c2Footprint)} m² fp (union) → ×(2+${row.ch}H) = ${round2(c2Surface)} → −(${round2(c2Deduct)}) = ${round2(c2Net)}`;
      } else {
        const parts = groupEntries.map(([h, group]) => {
          const label = group.length > 1 ? `[${group.map((g) => g.txt).join("+")}]` : group[0].txt;
          const gFp = round2(unionAreaPx(group.map((g) => outlineOf(g.s))) * rowScale * rowScale);
          if (typeof h === "string") return `${label} = ${gFp} m² ${h} only`;
          return `${label} fp=${gFp} ×(2+${h}H) = ${round2(gFp * (2 + h))}`;
        });
        c2Working = `${parts.join(" + ")} → surface Σ = ${round2(c2Surface)} → −(${round2(c2Deduct)}) = ${round2(c2Net)}`;
      }
      row.c2 = {
        shapes: c2Shapes.map(({ s, w, l, m2, h_override, only }) => ({ w, l, ...(isPoly(s) ? { sides: s.pts.length } : {}), m2, h_override,
          ...(only ? { surfaces: only } : {}) })),
        footprint_m2: round2(c2Footprint), overlap_netted: overlapNetted,
        ceiling_height: row.ch, factor: singleRoomGroup ? `(2 + ${row.ch}H)`
          : !hasAll ? `${onlyWords.join(" + ")} only (area once, no walls)` : "(2 + H) per shape group — see height_groups / working",
        height_groups: heightGroups,
        surface_m2: round2(c2Surface),
        deductions: { wall_strip: round2(deduct.wall_strip),
                      ceiling_strip: round2(deduct.ceiling_strip),
                      floor_strip: round2(deduct.floor_strip) },
        net_m2: round2(c2Net),
        working: c2Working,
      };
      // NET is the priced figure — but ONLY when a C2 zone is actually drawn. A room with strip
      // and NO C2 zone has no Condition 2 scope at all, not a negative one: 0 − stripped used to
      // export here as a negative condition2_net_m2, which the engine correctly refuses as the
      // double-height signature. Surfaced by the v7.0 acceptance run (a strip-only synthetic
      // room hard-errored the engine); latent since v4.0 because every real room had a C2 zone.
      // v7.5 item 6 — FULL-STRIP SIGNATURE (matches quantify v7.10's carve-out exactly, on the same
      // 2-dp figures): C2 drawn, net <= 0, AND wall strip > 0 AND ceiling strip > 0 (a floor strip is
      // NOT required). A wet room stripped wall + ceiling has nothing left to surface-clean, so the
      // net is CLAMPED to 0 (never negative) and a non-blocking C2_FULL_STRIP_SIGNATURE flag asks
      // the operator to confirm it is not a double-height space. The gross (surface, deductions)
      // keeps its true values for audit. WITHOUT the signature, net <= 0 is still the double-height
      // / stairwell case: the real negative number is exported and C2_NET_NOT_POSITIVE hard-errors.
      row.fullStrip = hasAll && round2(c2Net) <= 0 &&
        round2(row.counts.wall_strip || 0) > 0 && round2(row.counts.ceiling_strip || 0) > 0;
      if (row.fullStrip) {
        row.c2.net_m2 = 0;
        row.c2.working += " → full-strip signature (wall + ceiling stripped): net clamped to 0";
      }
      row.c2.full_strip = row.fullStrip;
      row.counts.condition2 = c2Shapes.length ? (row.fullStrip ? 0 : round2(c2Net)) : 0;
      // D1.3 — cabinetry working (footprint -> perimeter x height -> face).
      const cabShapes = rs.filter((s) => s.cat === "cabinetry");
      row.cabMissingH = cabShapes.some((s) => !cabHOf(s));
      row.cabFootprint = cabShapes.reduce((a, s) => a + areaPxOf(s) * rowScale * rowScale, 0);
      row.cabWorking = {
        shapes: cabShapes.map((s) => {
          if (isPoly(s)) {   // v8.0 — the real outline: its perimeter wraps the face, its area is the top
            const h = cabHOf(s), perimeter_m = round2(perimPxOf(s) * rowScale), top_m2 = round2(areaPxOf(s) * rowScale * rowScale);
            return { ...wlOf(s, rowScale), perimeter_m, height_m: h, top_m2, face_m2: h ? round2(cabFaceOf(s)) : 0 };
          }
          const L = round2(s.w * rowScale), W = round2(s.h * rowScale), h = cabHOf(s), perimeter_m = round2(2 * (L + W));
          // face = vertical wrap + TOP. The top must appear here AND in the working string below:
          // showing the wrap-only expression beside a total that includes the top makes the working
          // figures internally inconsistent, and the working figures are the control.
          const top_m2 = round2(L * W);
          return { w: L, l: W, perimeter_m, height_m: h, top_m2,
                   face_m2: h ? round2(perimeter_m * h + L * W) : 0 };
        }),
        footprint_m2: round2(row.cabFootprint), face_m2: round2(row.counts.cabinetry),
        working: cabShapes.length
          ? cabShapes.map((s) => {
              if (isPoly(s)) { const h = cabHOf(s), P = round2(perimPxOf(s) * rowScale), A = round2(areaPxOf(s) * rowScale * rowScale); return h ? `(${P} perimeter)×${h} + (${A}) top` : `(${s.pts.length}-sided ${A} m²) NO HEIGHT`; }
              const L = round2(s.w * rowScale), W = round2(s.h * rowScale), h = cabHOf(s);
              return h ? `(2×(${L}+${W}))×${h} + (${L}×${W}) top` : `(${L}×${W}) NO HEIGHT`;
            }).join(" + ") + ` = ${round2(row.counts.cabinetry)} m² face`
          : "no cabinetry drawn",
      };
      // v7.5 item 4 — contingent working, mirroring the cabinetry / condition2 blocks, so a thin
      // strip is auditable in the export and not only as a total. m2 is the same plain sum as
      // contingent_m2 (unchanged in meaning).
      const contShapes = rs.filter((s) => s.cat === "contingent");
      row.contWorking = {
        // v7.9 item 15b — an "On wall" strip adds wall: true and h (the room ceiling height); its
        // m2 is long side x h. A plan strip is unchanged (no wall/h keys).
        shapes: contShapes.map((s) => ({ ...wlOf(s, rowScale), m2: round2(qtyOf(s) || 0),
          ...(s.onWall ? { wall: true, h: round2(roomCH(s.room)) } : {}) })),
        m2: round2(row.counts.contingent || 0),
        working: contShapes.length
          ? contShapes.map((s) => s.onWall ? `(${round2(contWallLenOf(s))}×${round2(roomCH(s.room))} wall)` : dimTxt(s, rowScale)).join(" + ") + ` = ${round2(row.counts.contingent || 0)} m²`
          : "no contingent drawn",
      };
      // v5.0 — a VOID ROOM carries its own decon + insulation rather than feeding the job-wide
      // bucket. Batts and blown-in are reported separately: different removal rates.
      if (isVoid) {
        const vs = rs.filter((s) => s.cat === "roof_void_decon");
        const dec = vs.reduce((a, s) => a + (qtyOf(s) || 0), 0);
        const batts = vs.filter((s) => s.insulation && s.insulationType === "batts").reduce((a, s) => a + (qtyOf(s) || 0), 0);
        const blown = vs.filter((s) => s.insulation && s.insulationType === "blown_in").reduce((a, s) => a + (qtyOf(s) || 0), 0);
        // v7.9 item 15a (BMLJ00849) — "Visibly affected only": the void is drawn whole, and the
        // assessor TYPES the visibly affected area on the void room. decon_m2 (the priced figure)
        // is that typed area; the drawn area rides as decon_drawn_m2. Not typed = the drawn area,
        // exported with VOID_AFFECTED_NOT_SET. Never a ratio, never inferred.
        const mode = property.roof_void_mode || "all_surfaces";
        const aff = parseFloat(room.affected_m2);
        const useAff = mode === "visibly_affected" && aff > 0;
        row.voidAffectedUnset = mode === "visibly_affected" && dec > 0 && !useAff;
        row.voidAffectedOver = useAff && round2(aff) > round2(dec);
        row.voidWork = {
          void_type: room.void_type,
          decon_mode: mode, decon_drawn_m2: round2(dec),
          decon_basis: useAff ? "visibly_affected_entered" : "drawn",
          decon_m2: round2(useAff ? aff : dec), insulation_batts_m2: round2(batts), insulation_blown_m2: round2(blown),
          shapes: vs.map((s) => ({ ...wlOf(s, rowScale), m2: round2(qtyOf(s) || 0),
            insulation: !!s.insulation, insulationType: s.insulation ? s.insulationType : null })),
          working: vs.length
            ? vs.map((s) => dimTxt(s, rowScale)).join(" + ") + ` = ${round2(dec)} m² decon`
            : "no void decon zone drawn",
        };
        if (useAff) row.voidWork.working += ` drawn; visibly affected ${round2(aff)} m² entered`;
      }
      return row;
    }).filter(Boolean);
  };
  // Global totals for the two property-scope drawn categories (room assignment ignored).
  const computePropertyTotals = () => {
    // v5.0 — roof-void shapes that sit inside an explicit VOID ROOM are that room's, not the
    // job's. Excluding them here is what stops a void being counted twice once phase 5 drops
    // the property.roof_void path entirely. Shapes NOT in a void room keep the old behaviour,
    // so a v4.x job that has never been touched exports exactly as it did.
    const voidRoomIds = new Set(rooms.filter((r) => r.void_type).map((r) => r.id));
    const roofShapes = shapes.filter((s) => s.cat === "roof_void_decon" && !voidRoomIds.has(s.room));
    const decon_m2 = roofShapes.reduce((a, s) => a + (qtyOf(s) || 0), 0);
    const insBatts = roofShapes.filter((s) => s.insulation && s.insulationType === "batts").reduce((a, s) => a + (qtyOf(s) || 0), 0);
    const insBlown = roofShapes.filter((s) => s.insulation && s.insulationType === "blown_in").reduce((a, s) => a + (qtyOf(s) || 0), 0);
    // floor protection stays genuinely job-wide and is SUMMED across every floor
    const floorProt = shapes.filter((s) => s.cat === "floor_protection").reduce((a, s) => a + (qtyOf(s) || 0), 0);
    // D1.3 — roof-void working (shape list + human-readable calculation).
    const roofWorking = {
      // property-scope shapes can sit on ANY floor, so each is dimensioned at its own floor's scale
      shapes: roofShapes.map((s) => ({ ...wlOf(s, scaleOf(s) || 0), m2: round2(qtyOf(s) || 0),
        insulation: !!s.insulation, insulationType: s.insulation ? s.insulationType : null })),
      decon_m2: round2(decon_m2), insulation_batts_m2: round2(insBatts), insulation_blown_m2: round2(insBlown),
      working: roofShapes.length
        ? roofShapes.map((s) => dimTxt(s, scaleOf(s) || 0)).join(" + ") + ` = ${round2(decon_m2)} m² decon`
        : "no roof void zone drawn",
    };
    return { decon_m2, insBatts, insBlown, floorProt, roofWorking };
  };
  // ---------- v6.0 item 3: insulation removal, DE-DUPLICATED ----------
  // A strip-ceiling shape and a roof-void shape routinely cover the same void from two
  // directions. Summing them over-charges the client by the overlap, and it is INVISIBLE on
  // inspection because each shape looks individually correct — the same failure mode as the
  // Condition 2 double-count. So the area is the geometric UNION, never the sum.
  //
  // Unioned PER FLOOR (shape coordinates only share a pixel space within one floor) and PER
  // TYPE (you cannot pull batts and blown-in out of the same square metre, and they price
  // differently). Where the two types overlap, that is physically contradictory and almost
  // certainly a markup error, so it is FLAGGED rather than silently resolved either way.
  // unionAreaPx snaps near-coincident edges first — without that, hand-drawn shapes meant to
  // coincide sit 12.9-19.3 mm apart and the union degenerates back to the sum.
  const computeInsulationRemoval = () => {
    const flagged = shapes.filter((s) => isArea(s) && s.insulation && INSULATION_CATS.has(s.cat));
    const byFloor = [];
    let batts = 0, blown = 0, all = 0, crossOverlap = false;
    for (const f of floors) {
      const fs = flagged.filter((s) => (s.floorId ?? f.id) === f.id && s.floorId === f.id);
      if (!fs.length) continue;
      const sc = f.scale;
      const toRect = outlineOf;
      const areaOf = (arr) => sc ? unionAreaPx(arr.map(toRect)) * sc * sc : 0;
      const bShapes = fs.filter((s) => s.insulationType !== "blown_in");   // default/batts
      const nShapes = fs.filter((s) => s.insulationType === "blown_in");
      const bA = areaOf(bShapes), nA = areaOf(nShapes), allA = areaOf(fs);
      // union(all) < union(batts)+union(blown) means the two TYPES overlap each other
      const cross = round2(allA) < round2(bA + nA);
      if (cross) crossOverlap = true;
      const rawSum = sc ? fs.reduce((a, s) => a + areaPxOf(s) * sc * sc, 0) : 0;
      batts += bA; blown += nA; all += allA;
      byFloor.push({
        floor: f.name || "", batts_m2: round2(bA), blown_in_m2: round2(nA),
        raw_sum_m2: round2(rawSum), netted_m2: round2(allA),
        overlap_netted: round2(allA) < round2(rawSum), cross_type_overlap: cross,
        shape_ids: fs.map((s) => s.id),
        working: `union of ${fs.length} insulation-flagged shape(s) [${fs.map((s) => s.id).join(", ")}] = ${round2(allA)} m² (raw sum ${round2(rawSum)} m²)`,
      });
    }
    // total_m2 is the union of ALL insulation shapes, so it can NEVER be overstated — not the
    // sum of the per-type unions, which would double-count any area where the two types overlap.
    // When they do overlap the SPLIT is what becomes unreliable, and that is what gets flagged.
    return { batts_m2: round2(batts), blown_in_m2: round2(blown), total_m2: round2(all),
             cross_type_overlap: crossOverlap, by_floor: byFloor,
             split_exceeds_total: round2(batts + blown) > round2(all),
             overlap_netted: byFloor.some((b) => b.overlap_netted) };
  };

  // ---------- v7.0 item 8: equipment marker aggregation ----------
  // Counts come from PLACED MARKERS, per room, plus property-level totals (sum of rooms) so
  // existing consumers keep a single number. heat_mats_m2 rides on drymatic markers and is
  // REQUIRED — a blank one contributes 0 and raises a flag, never a silent default.
  const computeEquipment = () => {
    const byRoom = new Map();   // room id -> { <exportKey>: n..., heat_mats_m2 }
    const totals = {};
    for (const k of MARKER_KINDS) totals[k.exportKey] = 0;
    totals.heat_mats_m2 = 0;
    let heatUnset = 0, unassigned = 0;
    for (const m of markers) {
      const kind = markerKindById(m.kind); if (!kind) continue;
      if (m.room == null) unassigned++;
      const key = m.room ?? null;
      if (!byRoom.has(key)) { const o = {}; for (const k of MARKER_KINDS) o[k.exportKey] = 0; o.heat_mats_m2 = 0; byRoom.set(key, o); }
      const rec = byRoom.get(key);
      rec[kind.exportKey]++; totals[kind.exportKey]++;
      if (kind.hasHeatMats) {
        const hm = parseFloat(m.heatMatsM2);
        if (hm > 0) { rec.heat_mats_m2 = round2(rec.heat_mats_m2 + hm); totals.heat_mats_m2 = round2(totals.heat_mats_m2 + hm); }
        else heatUnset++;
      }
    }
    return { byRoom, totals, heatUnset, unassigned, any: markers.length > 0 };
  };

  // ---------- v7.0 item 9: containment zone consolidation ----------
  // Drawn containment barriers can carry a zone id/name (free text on the selected shape).
  // Named zones consolidate across rooms so a multi-room zone exports as ONE zone — this is
  // what quantify v7.03 currently reconstructs with a CONFIRM; the explicit id kills the ask.
  // Unzoned barriers stay per-room-only (containment_count keeps working regardless).
  const computeContainmentZones = () => {
    const zones = new Map();   // zone name -> { rooms:Set, barrier_count }
    let unzoned = 0;
    for (const s of shapes) {
      if (s.cat !== "containment") continue;
      const z = (s.zone || "").trim();
      if (!z) { unzoned++; continue; }
      if (!zones.has(z)) zones.set(z, { rooms: new Set(), barrier_count: 0 });
      const rec = zones.get(z);
      rec.barrier_count++;
      const rm = rooms.find((r) => r.id === s.room);
      if (rm) rec.rooms.add(rm.name || "(unnamed)");
    }
    return {
      zones: [...zones.entries()].map(([zone_id, v]) => ({ zone_id, rooms: [...v.rooms], barrier_count: v.barrier_count })),
      unzoned_barrier_count: unzoned,
    };
  };

  // ---------- v7.8 item 3: assessment findings ----------
  // Never counted as equipment (computeEquipment ignores these kinds) and never priced.
  const computeFindings = () => markers.filter((m) => findingKindById(m.kind)).map((m) => {
    const rm = rooms.find((r) => r.id === m.room);
    return {
      kind: m.kind,
      room: rm ? (rm.name || "") : null,
      floor: floors.find((f) => f.id === (m.floorId ?? activeFloor))?.name || "",
      x: round2(m.x), y: round2(m.y),
    };
  });

  // ---------- scope-image legend (v6.0 item 1; moved here from App.jsx in v7.8 so it is testable) ----------
  // Legend quantities must match what the QUOTE says: Condition 2 is the NET, cabinetry is FACE,
  // containment is a count. v7.8 item 4 (Jordan 18 Nov 2026, "No-dims export in app v7.8"): with
  // noDims the legend carries NO dimension, length or area — Tier 1 client documents carry none.
  // Counts (containment set-ups, markers) are not dimensions and stay.
  const scopeLegendEntries = (fid, fShapes, { noDims = false } = {}) => {
    const rowsF = roomRows().filter((r) => r.floorId === fid);
    const out = [];
    for (const c of LEFT_BAR_CATS) {   // v7.5 item 2 — legend follows the left-bar order
      const cs = fShapes.filter((s) => s.cat === c.id);
      if (!cs.length) continue;
      const sum = (arr, fn) => arr.reduce((a, s) => a + (fn(s) || 0), 0);
      let text;
      if (c.id === "containment") {
        const tape = cs.filter((s) => containMethodOf(s) === "tape_seal");
        const noZip = cs.filter((s) => containMethodOf(s) === "no_zip");
        const diff = cs.filter((s) => containMethodOf(s) === "diffuser_seal");
        const zip = cs.length - tape.length - noZip.length - diff.length;
        if (zip) out.push({ color: c.color, kind: "line", label: c.label, text: `${zip} ×` });
        if (noZip.length) out.push({ color: c.color, kind: "line", dash: "no_zip", label: "Containment — wall with no zip", text: `${noZip.length} ×` });
        if (tape.length) out.push({ color: c.color, kind: "line", tapeSeal: true, label: "Containment — tape seal (door)", text: `${tape.length} ×` });
        if (diff.length) out.push({ color: c.color, kind: "line", dash: "diffuser_seal", label: "Containment — diffuser tape seal", text: `${diff.length} ×` });
        continue;
      }
      if (noDims) text = "";
      else if (c.id === "condition2") text = `${fmt(round2(rowsF.reduce((a, r) => a + (r.counts.condition2 || 0), 0)))} m² net`;
      // Cabinetry with no height set computes 0. Printing a confident "0.00 m²" onto a figure
      // that goes out with a quote is how a scope silently loses a line — say so instead.
      else if (c.id === "cabinetry") text = cs.some((s) => !cabHOf(s))
        ? "height not set ⚠" : `${fmt(round2(sum(cs, qtyOf)))} m² face`;
      else if (c.id === "wall_strip") text = `${fmt(round2(sum(cs, qtyOf)))} m² · ${fmt(round2(sum(cs.filter((s) => !s.skirtingOnly), lenOf)))} Lm`;
      // v7.9 item 15a — in "Visibly affected only" the void legend prints the ENTERED area, not the
      // whole drawn void (BMLJ00849 printed 111.92 m²). Shapes outside a void room keep the drawn sum.
      else if (c.id === "roof_void_decon" && property.roof_void_mode === "visibly_affected") {
        const vr = rowsF.filter((r) => r.voidWork);
        const inVoid = new Set(vr.map((r) => r.roomId));
        const loose = round2(sum(cs.filter((s) => !inVoid.has(s.room)), qtyOf));
        text = vr.some((r) => r.voidAffectedUnset) ? "visibly affected area not set ⚠"
          : `${fmt(round2(vr.reduce((a, r) => a + r.voidWork.decon_m2, 0) + loose))} m² visibly affected`;
      }
      else text = `${fmt(round2(sum(cs, qtyOf)))} m²`;
      out.push({ color: c.color, kind: c.kind, label: c.label, text });
      // v7.5 item 3 — the insulation-flagged wall strip gets its own swatch variant + line
      const ins = c.id === "wall_strip" ? cs.filter(wallInsulationOn) : [];
      if (ins.length) out.push({ color: c.color, kind: "line", insulation: true, label: "Wall strip + cavity insulation removal", text: noDims ? "" : `${fmt(round2(sum(ins, qtyOf)))} m²` });
    }
    return out;
  };
  // Marker legend lines (equipment and findings) for one image: counts only; heat mats m² is an area
  // and is left out of a no-dimensions image.
  const markerLegendEntries = (fMarkers, kinds, { noDims = false } = {}) => kinds.map((k) => {
    const ms = fMarkers.filter((m) => m.kind === k.id);
    if (!ms.length) return null;
    const heat = k.hasHeatMats ? round2(ms.reduce((a, m) => a + (parseFloat(m.heatMatsM2) || 0), 0)) : 0;
    const heatTxt = k.hasHeatMats && !noDims ? (heat > 0 ? ` · ${fmt(heat)} m² heat mats` : " · heat mats NOT SET ⚠") : "";
    return { kindId: k.id, label: k.label, text: `${ms.length} ×${heatTxt}` };
  }).filter(Boolean);

  // ---------- export (real downloads — self-hosted, no sandbox; copy/paste modal kept for Cowork paste-in) ----------
  const round2 = (v) => Math.round(v * 100) / 100;
  const buildExport = ({ reexportedFromProject = false, projectSavedAt = null } = {}) => {
    const exportRows = roomRows().filter((r) => !r.isUnassigned || r.any);
    const pt = computePropertyTotals();
    const ins = computeInsulationRemoval();
    const eq = computeEquipment();
    const cz = computeContainmentZones();
    const findings = computeFindings();
    const legacyEquip = {};
    for (const k of LEGACY_EQUIP_KEYS) {
      const v = parseFloat(property[`legacy_${k}`]);
      if (v > 0) legacyEquip[k] = v;
    }
    const cavity = wallCavityByRoom();
    return {
      job: jobName || "UNNAMED JOB",
      exported_at: new Date().toISOString(),
      source: `bml-floorplan-markup ${APP_VERSION}`,
      // v7.5 item 8 — provenance: a basis regenerated from a PROJECT file is distinguishable
      // from a live export. project_saved_at is the PROJECT file's own savedAt (null if absent).
      reexported_from_project: reexportedFromProject,
      project_saved_at: reexportedFromProject ? projectSavedAt : null,
      pricing: "QUANTITIES ONLY — this tool never applies rates or pricing. Any pricing engine consumes this JSON.",
      calibration: scale ? { scale_m_per_px: scale, reference_px: calPx, reference_m: calPx * scale } : null,
      // v5.0 — every floor's own calibration. Rooms reference a floor by its TYPED label.
      floors: floors.map((f, i) => ({
        id: f.id, name: f.name || "", order: i + 1,
        scale_m_per_px: f.scale ?? null,
        calibration: f.scale && f.calLine
          ? { reference_px: Math.hypot(f.calLine.x2 - f.calLine.x1, f.calLine.y2 - f.calLine.y1),
              reference_m: Math.hypot(f.calLine.x2 - f.calLine.x1, f.calLine.y2 - f.calLine.y1) * f.scale }
          : null,
      })),
      // VERSION HANDSHAKE. The engine asserts on this exact string and must REJECT a convention
      // it does not recognise rather than infer one. String taken verbatim from
      // BML_Markup_App_v5_0_MULTIFLOOR_PLAN.md §5 — note it drops the
      // "(bml-floorplan-quantify-quote)" qualifier that v4.x carried.
      markup_convention: "BML v7.0 — MULTI-FLOOR; C2 NETTED; INSULATION DE-DUPLICATED; EQUIPMENT MARKERS; FLOOR COVERINGS",
      equipment_model: "v7.0 (CO 2026-08-27 item 8) — equipment counts come from PLACED MARKERS, per room. Each room carries split_ac_decon_insitu_count / split_ac_decommission_count / afd_count / dehumidifier_count / drymatic_boost_count / heat_mats_m2; property carries the TOTALS (sum of rooms) under the same names. LEGACY ALIASES: property.afd_units, dehum_units, drymatic_units, ac_split_units are now DERIVED from marker totals (afd_units=afd_count, dehum_units=dehumidifier_count, drymatic_units=drymatic_boost_count, ac_split_units=split_ac_decon_insitu_count) so pre-v7 consumers keep reading a number — update to the *_count keys. The ×days inputs remain property-level (equipment duration is job-level). drying_mat_units/drying_mat_days are DEAD, and per the 27 Aug addendum the property-level mats m² input is gone too: drying/heat mats area rides ONLY on Drymatic Boost markers as heat_mats_m2 (property.drying_mats_m2 is DEPRECATED and always 0). A job saved before v7.0 that still carries old unit counts exports them under property.equipment_legacy with a hard flag — they are never silently dropped and never silently converted (counts have no positions; units are not m²).",
      insulation_model: "v6.0 — INSULATION REMOVAL IS DE-DUPLICATED. Both a strip-ceiling shape and a roof-void shape can carry an insulation-removal flag, and they routinely cover the SAME void from two directions. property.insulation_removal is the AUTHORITATIVE, already-netted figure: the geometric UNION per floor and per type, with near-coincident edges snapped first. PRICE total_m2 / batts_m2 / blown_in_m2 FROM THERE. The per-room insulation_batts_m2 / insulation_blown_m2 exist ONLY on void rooms and are kept for audit ONLY: they omit every insulation-flagged strip-ceiling shape outside a void room (so summing them UNDER-charges), and within one void room they are a plain per-shape sum (so overlapping shapes there OVER-charge). Never derive insulation from them. total_m2 is the union of ALL insulation shapes and can never be overstated; where the two TYPES overlap the batts/blown split is unreliable and a hard ERROR flag says so, because the same square metre cannot have both removed. v6.0 also RETIRES ceiling_void as a room type: a ceiling void between storeys is scoped with the strip-ceiling shape and its insulation option, not as its own room. Only roof_void remains, and a roof-void shape is bound to a roof-void room by void_type — never by room name.",
      multifloor_model: "v5.0 — a job has FLOORS. floors[] carries each floor's own calibration; every room carries `floor` (the floor's TYPED label, never invented by the app — it may be \"\" if unlabelled) and `void_type`. PROPERTY SCOPE IS ENTERED ONCE PER JOB and is therefore already a combined total across every floor, including floor_protection_m2 — there is nothing to merge or de-duplicate, and a consumer must NOT attempt to. VOID ROOMS: void_type is `ceiling_void` (between an upper and a lower floor) or `roof_void` (between the top floor and the roof), and is ALWAYS an explicit human selection. Key off void_type ONLY — NEVER off the room name, which is free text: a room named \"understair void\" with void_type null is an ORDINARY room and is flagged, not reinterpreted. A void room carries decon_m2 + insulation_batts_m2 + insulation_blown_m2 + void_decon{} and is otherwise an ordinary room (own ceiling height, containment, strip). property.roof_void is GONE unless a legacy job still has roof-void shapes outside a void room, in which case it is present AND a hard ERROR flag is raised — never silently dropped.",
      condition2_model: "v5.0 — condition2_net_m2 is the PRICED figure and it is ALREADY NETTED. SURFACE: all Condition 2 shapes in a room are UNIONED (with near-coincident edges snapped within ~25 mm first, because shapes drawn by hand to abut are never numerically coincident — measured 12.9 mm and 19.3 mm on real markup — and an un-snapped union keeps the internal wall it exists to remove), then surface = 2 x union_area + union_perimeter x ceiling_height. Floor and ceiling are AREAS (2 x union area); walls are PERIMETER x height. The earlier footprint x (2 + H) form is DEAD: it multiplied the floor AREA by the height to get the wall term, which is only correct in a 4 x 4 m room — it under-read small rooms (1x1: -62%) and over-read large ones (10x10: +49%). NET: surface minus (wall_strip + ceiling_strip + floor_strip), because a stripped surface is already paid for twice (strip rate + cavity remediation) and must not be charged a third time as a Condition 2 clean. A per-shape height override (c2H) puts a shape in its own height group for double-height stairwells and raked ceilings. condition2_m2 is an ALIAS OF THE NET so no consumer can accidentally read the gross; the gross is condition2_surface_m2 (audit only). 'Full strip' no longer exists — floor_strip and ceiling_strip are separate overlays.",
      // v7.5 — ADDITIVE ONLY. markup_convention above is deliberately unchanged (still MAJOR 7).
      v8_2_model: "v8.2 (Jordan 23 Dec 2026) — walls stripped from both sides are found from the drawing: parallel wall strip lines up to 0.25 m apart that run alongside each other for 0.2 m or more. rooms[].wall_cavity_paired_m2 (that room's wall strip which shares a cavity) and wall_cavity_both_faces_m2 (open frame the room counts once: shared length x the lower strip height) replace the per-line both_faces_pair and cavity_owner keys; rooms[].wall_cavity_pairs is audit detail. Flags WALL_PAIR_INCOMPLETE and WALL_PAIR_NO_OWNER are retired.",
      v7_11_model: "v7.11 (Jordan rulings 11 to 16 Dec 2026, PA-2026-12-11-06, PA-2026-12-12-05, PA-2026-12-14-04) — ADDITIVE ONLY: no key removed, renamed or re-typed; markup_convention unchanged. (1) findings[].kind may also be finding_water_damage (Visible water damage) or finding_mould_growth (Visible mould growth); still never equipment, never counted, never priced. (2) rooms[].wall_strip.lines[] may carry both_faces_pair (a pair id shared by the two faces of one wall, each face drawn in its own room) and cavity_owner (true on the face whose room counts the open frame once for DC01); absent = one face only, as before. WALL_PAIR_INCOMPLETE (ERROR) when a pair id is not on exactly two lines; WALL_PAIR_NO_OWNER (FLAG) when neither face is the owner (the engine then takes the first in export order). (3) CEILING_HEIGHT_NOT_SET (ERROR): a room with markup whose ceiling height is blank, 0 or not a number (the maths uses 2.4 m); C2 rooms keep C2_NO_CEILING_HEIGHT. (4) behavioural: Tier 1 no-dimension images paint out the plan's own size and length labels (found by text recognition, checked and added to by hand, saved per floor as floors[].eraseBoxes); no quantity changes.",
      v7_10_model: "v7.10 (Jordan 14 Dec 2026, BMLJ00879) — ONE FLAG REMOVED: C2_SURFACE_OVER_STRIPPED no longer fires (advisory only; no reader priced from it). No key added, removed, renamed or re-typed; no quantity changes; markup_convention unchanged.",
      v7_9_model: "v7.9 (BMLJ00849 capture items 15 and 16, Jordan go-ahead 4 Dec 2026) — ADDITIVE ONLY: no key removed, renamed or re-typed; markup_convention unchanged. (15a) VOID ROOMS: rooms[].decon_mode and rooms[].void_decon.decon_mode = property.roof_void_mode; rooms[].decon_drawn_m2 and void_decon.decon_drawn_m2 = the drawn void area; void_decon.decon_basis 'drawn' | 'visibly_affected_entered'. In 'visibly_affected' mode with an area typed on the void room, decon_m2 IS that typed area (the priced figure); otherwise decon_m2 = the drawn area, as before, and VOID_AFFECTED_NOT_SET (FLAG) is raised when the mode is visibly_affected. VOID_AFFECTED_EXCEEDS_DRAWN (FLAG) when the typed area is larger than the drawn void. Insulation stays the drawn area. (15b) CONTINGENT ON WALL: a contingent rect ticked 'On wall (full height)' exports long side x the room ceiling height as its m2 (contingent_m2 and contingent.shapes[] carry it; the shape gains wall: true, h). A contingent rect under 300 mm wide and not ticked raises CONTINGENT_THIN_NOT_WALL (FLAG). (16) behavioural: the editor never writes over a job record that changed in the store since it loaded it (no schema change).",
      v7_8_model: "v7.8 (Jordan rulings 9 Oct to 27 Nov 2026) — ADDITIVE ONLY: no key removed, renamed or re-typed; markup_convention unchanged. (3) findings: top-level [{kind, room, floor, x, y}] for the assessment-findings markers (finding_moisture, finding_fungal_room_air, finding_fungal_cavity, finding_fungal_surface, finding_thermal); x, y in plan px of that floor. NEVER equipment, never counted in any *_count, never priced. (5) void_type may be \"subfloor\" (Subfloor void room, badge SUBFLOOR). (6) rooms[].containment_barriers[].method \"zip_wall\" | \"tape_seal\" (tape seal = a door taped shut airtight, not a thoroughfare; price list containment_tape_seal_each, CONT7); absent on older exports = zip wall. (7) window_ac_count per room (where markers exist) and on property, beside the split AC counts: a disused window unit is contained in situ, no line. (9) rooms[].floor_covering_label beside floor_covering_detail, and rooms[].floor_strip.shapes[] {w, l, m2, floor_covering_detail, floor_covering_label}; the priced value floor_covering_type is unchanged. (10a) rooms[].circuit_board_isolation (bool; only a void room can be true) = electrical_isolation_each.roof_void_circuit_board_isolation; void rooms no longer offer the per-fitting tick. New flags: ISO_COUNT_MISSING (ERROR), VOID_ROOM_FITTING_ISO (FLAG), FINDING_NO_ROOM (FLAG), ROOM_NAME_UNCLOSED_BRACKET (FLAG).",
      v7_7_model: "v7.7 (Jordan 13 Nov 2026) — ADDITIVE: property.asbestos_tests (number) = how many asbestos identification tests when asbestos_testing is true, else 0. quantify_quote.py already reads it (asbestos_tests x asbestos_test_each; 0 = a quantity-0 line, count confirmed on site). Asbestos testing ticked with no count raises ASBESTOS_TEST_COUNT_NOT_SET (FLAG). markup_convention unchanged.",
      v7_6_model: "v7.6 (Jordan 13 Nov 2026) — property.contents_inventory RE-TYPED from boolean to \"included\" | \"optional\" | false. \"included\" = the inventory is priced in the base; \"optional\" = an #OPTIONAL# quote line; false = not selected (engine spec 19 default: optional). A job saved before v7.6 with true exports \"included\". Engine readiness: quantify_quote.py inventory_mode() (engine v7.59) reads true, \"included\" and \"optional\". markup_convention unchanged.",
      v8_3_model: "v8.3 (Jordan 24 Dec 2026, BMLJ00885) — property.contents = {base: \"\" | customer | onsite_location | onsite_container | offsite | none, base_inventory, options: [onsite_location | onsite_container | offsite | inventory, in the order ticked]}; off-site storage always carries the inventory (an off-site base exports base_inventory true; an off-site option includes it). contents_packout, contents_inventory and contents_storage are derived from it. property.waste_method = skip | trailer | van | null; skip_bin is true only for a skip. condition2 shapes may carry surfaces 'ceiling' | 'floor': that one surface, area once, no walls, and only strip off that surface is deducted. New flags CONTENTS_CONFIRM_MAPPING and WASTE_METHOD_NOT_SET. markup_convention unchanged. Engine readiness: quantify_quote.py v8.45 reads contents and waste_method.",
      v8_4_model: "v8.4 (Jordan 24 Dec 2026) — rooms[].containment_barriers[].method may be 'diffuser_seal' (a ducted AC diffuser taped shut): priced flat per diffuser, never as a door tape seal. ADDITIVE; markup_convention unchanged. Engine readiness: quantify_quote.py v8.46.",
      v7_5_model: "v7.5 (CO-2026-09-22-MARKUP) — ADDITIVE ONLY: no key removed, renamed or re-typed; markup_convention unchanged. (1) numeric boxes commit as typed — behavioural, no schema change. (2) Condition 2 first in the left bar — presentation only. (3) WALL-CAVITY INSULATION: rooms[].wall_strip.lines[].insulation_removal (bool; always false on a skirting-only line), rooms[].wall_insulation_removal_m2 = sum of the flagged lines' m² (length × that line's removal height), property.wall_insulation_removal_m2 = sum over rooms. It is NEVER part of property.insulation_removal (roof-void / strip-ceiling horizontal planes, netted, batts vs blown split). (4) rooms[].contingent = {shapes:[{w,l,m2}], m2, working}; contingent_m2 unchanged; thin contingent shapes now persist. (5) rooms[].containment_barriers = [{length_m, id, floor}] with len == containment_count ALWAYS; length_m null (+ flag CONTAINMENT_LENGTH_MISSING) only where the barrier's floor is uncalibrated. (6) FULL-STRIP SIGNATURE — C2 drawn, net <= 0, wall_strip_m2 > 0 AND ceiling_strip_m2 > 0 (floor not required): condition2_net_m2 / condition2_m2 / condition2.net_m2 CLAMPED TO 0, rooms[].full_strip and condition2.full_strip true, flag C2_FULL_STRIP_SIGNATURE (FLAG); surface and deductions keep the true gross. Without the signature, net <= 0 still exports the real negative number with C2_NET_NOT_POSITIVE (ERROR), unchanged. (7) property.ch true|false|null and property.rate_variant 'ch'|'non_ch'|null — an explicit Yes/No in the job header, never inferred from a name; unset raises CH_FLAG_NOT_SET (FLAG). job stays a string; ac_variant is not written. (8) reexported_from_project (bool) and project_saved_at (the PROJECT file's savedAt, or null): true when this file was recomputed from a PROJECT file via 'Open PROJECT.json → Export quantities'. Flag severities use the app's existing vocabulary: ERROR = do not price; FLAG = non-blocking, a human confirms.",
      rooms: exportRows.map((r) => {
        const rEq = eq.byRoom.get(r.roomId ?? null) || null;
        const cav = cavity.get(r.roomId ?? null) || null;
        return {
        name: r.name, ceiling_height: r.ch,
        // the floor's TYPED label (never invented by the app); "" if Jordan hasn't labelled it yet
        floor: r.floorId ? (floors.find((f) => f.id === r.floorId)?.name || "") : null,
        // v5.0 VOID ROOM. The engine keys off void_type ONLY — never off the room name, which is
        // free text. An ordinary room is null here; a room merely NAMED "void" is an ordinary room.
        void_type: r.voidType || null,
        ...(r.voidWork ? {
          decon_m2: r.voidWork.decon_m2,
          decon_mode: r.voidWork.decon_mode, decon_drawn_m2: r.voidWork.decon_drawn_m2,   // v7.9 item 15a
          insulation_batts_m2: r.voidWork.insulation_batts_m2,
          insulation_blown_m2: r.voidWork.insulation_blown_m2,
          void_decon: r.voidWork,
        } : {}),
        strip_room: (r.counts.floor_strip > 0 || r.counts.ceiling_strip > 0 || r.counts.wall_strip > 0),
        floor_strip_m2: round2(r.counts.floor_strip),
        ceiling_strip_m2: round2(r.counts.ceiling_strip),
        // NETTED figure (authoritative). condition2_m2 is an alias of the NET so that a consumer
        // reading the old key can never pick up the un-netted gross.
        condition2_net_m2: round2(r.counts.condition2),
        condition2_m2: round2(r.counts.condition2),
        condition2_surface_m2: r.c2 ? r.c2.surface_m2 : 0,
        // null when NO C2 zone is drawn — the nested audit object must agree with the
        // top-level 0, not carry a negative net the flat keys deny (found by the v7.0
        // close-out review: t3 lounge showed top-level 0 with nested net_m2 -10.7).
        condition2: r.c2 && r.c2.shapes.length ? r.c2 : null,
        // v7.5 item 6 — full-strip signature (C2 net clamped to 0). A NEW boolean; the retired
        // full_strip_m2 stays absent.
        full_strip: !!r.fullStrip,
        cabinetry_face_m2: round2(r.counts.cabinetry),
        cabinetry_footprint_m2: round2(r.cabFootprint || 0),   // audit only — never priced
        cabinetry: r.cabWorking || null,
        contingent_m2: round2(r.counts.contingent),
        contingent: r.contWorking,   // v7.5 item 4 — {shapes:[{w,l,m2}], m2, working}
        wall_strip_linm: round2(r.wallLinm), wall_strip_m2: round2(r.counts.wall_strip),
        wall_strip: r.wallWorking || null,
        // v7.5 item 3 — wall-CAVITY insulation removal (sum of the flagged lines' m²). Never part of
        // property.insulation_removal (roof-void / strip-ceiling, netted, batts vs blown split).
        wall_insulation_removal_m2: round2(r.wallInsulM2 || 0),
        // v8.2 — flagged on both faces of one wall, counted in the other room (so the lines sum to more)
        ...(r.wallInsulShared ? { wall_insulation_shared_m2: r.wallInsulShared } : {}),
        // v8.2 — present only where a wall of this room is stripped from both sides (the engine reads both keys).
        ...(cav ? {
          wall_cavity_paired_m2: Math.min(round2(cav.paired), round2(r.counts.wall_strip || 0)),
          wall_cavity_both_faces_m2: round2(cav.both),
          wall_cavity_pairs: cav.pairs,
        } : {}),
        cornice_linm: round2(r.corniceLinm), skirting_linm: round2(r.skirtingLinm),
        containment_count: r.counts.containment,
        containment_barriers: r.barriers || [],   // v7.5 item 5 — [{length_m, id, floor}], len == containment_count
        // v7.0 item 1 — floor covering (detail verbatim from the selector; type is the 3-class
        // enum quantify already consumes). null when no floor-strip in the room or none chosen.
        floor_covering_detail: r.floorCovDetail,
        floor_covering_type: r.floorCovClass,
        // v7.8 item 9 — the option's full label (additive; the engine still prices floor_covering_type)
        floor_covering_label: r.floorCovLabel,
        floor_strip: r.hasFloorStrip ? { shapes: r.floorStripShapes } : null,
        // v7.0 item 9 — entered on the room row; quantify v7.06/v7.03 reads these and confirms
        // loudly when absent, so 0 is a REAL zero, not a default.
        electrical_fitting_count: r.elecFittings,
        plumbing_fixture_count: r.plumbFixtures,
        // v7.0 item 8 — equipment marker counts for THIS room (only present when markers exist)
        ...(rEq ? {
          split_ac_decon_insitu_count: rEq.split_ac_decon_insitu_count,
          split_ac_decommission_count: rEq.split_ac_decommission_count,
          afd_count: rEq.afd_count,
          dehumidifier_count: rEq.dehumidifier_count,
          drymatic_boost_count: rEq.drymatic_boost_count,
          heat_mats_m2: rEq.heat_mats_m2,
          window_ac_count: rEq.window_ac_count,   // v7.8 item 7 — contained in situ, never priced
        } : {}),
        // v4.2 - internal productivity signals (QUANTITIES ONLY, never priced here)
        productivity: {
          setups: r.any ? 1 : 0,                       // one mobilisation per room entered
          wall_runs: r.wallRuns || 0,                  // separate strip runs / angle changes
          wall_run_avg_linm: round2(r.wallRunAvgLinm || 0),
          c2_shapes: r.c2 ? r.c2.shapes.length : 0,
          _note: "Set-up = one per room entered. wall_runs = separate drawn strip runs; a 90-degree change of angle is a new run. Short average run length and many set-ups = slower per m2; long continuous runs = faster per m2. For Jordan's internal judgement on the rate/hours only - NOT a client-facing figure and NOT priced by this app.",
        },
        plumbing_iso: r.plumbIso, electrical_iso: r.elecIso,
        // v7.8 item 10(a) — void rooms: one circuit board isolation (quantify prices
        // electrical_isolation_each.roof_void_circuit_board_isolation), not per-fitting iso.
        circuit_board_isolation: r.boardIso,
      };}),
      // v7.8 item 3 — assessment findings (never equipment, never priced)
      findings,
      // Property scope is entered ONCE per job and is therefore already a combined total across
      // every floor — there is nothing for a downstream consumer to merge or de-duplicate.
      property: {
        // v7.5 item 7 — Claims Hero. `job` stays a STRING (the title); the choice lives here.
        // rate_variant is the key quantify v7.11 already reads for the CH electrical / plumbing
        // overrides. ac_variant is a SEPARATE AC-rate key and is never written from this.
        ch: chOfProperty(property),
        rate_variant: chOfProperty(property) === true ? "ch" : chOfProperty(property) === false ? "non_ch" : null,
        // v7.0 item 8 — equipment TOTALS derived from placed markers (sum of rooms), under the
        // per-room names, PLUS legacy aliases so pre-v7 consumers keep reading a single number.
        split_ac_decon_insitu_count: eq.totals.split_ac_decon_insitu_count,
        split_ac_decommission_count: eq.totals.split_ac_decommission_count,
        window_ac_count: eq.totals.window_ac_count,   // v7.8 item 7 — contained in situ, no line
        afd_count: eq.totals.afd_count,
        dehumidifier_count: eq.totals.dehumidifier_count,
        drymatic_boost_count: eq.totals.drymatic_boost_count,
        heat_mats_m2: eq.totals.heat_mats_m2,
        // legacy aliases (DERIVED — see equipment_model; drop after the engine moves to *_count)
        afd_units: eq.totals.afd_count, adf_units: eq.totals.afd_count,
        dehum_units: eq.totals.dehumidifier_count,
        drymatic_units: eq.totals.drymatic_boost_count,
        ac_split_units: eq.totals.split_ac_decon_insitu_count,
        // ×days stay as job-level inputs (equipment duration is not a per-room fact)
        afd_days: parseFloat(property.afd_days) || 0, adf_days: parseFloat(property.afd_days) || 0,
        dehum_days: parseFloat(property.dehum_days) || 0,
        dbkii_days: parseFloat(property.dbkii_days) || 0,
        drymatic_days: parseFloat(property.drymatic_days) || 0,
        // v7.0 item 4 + 27 Aug ADDENDUM — drying_mat_units/days are DEAD, and the property
        // m² box is gone too: mats area rides ONLY on Drymatic markers (heat_mats_m2). This
        // key is DEPRECATED and always 0; the engine ignores it and CONFIRMs on non-zero.
        drying_mats_m2: 0,
        air_mover_units: parseFloat(property.air_mover_units) || 0, air_mover_days: parseFloat(property.air_mover_days) || 0,
        ac_ducted_units: parseFloat(property.ac_ducted_units) || 0,
        ac_duct_removal_rooms: parseFloat(property.ac_duct_removal_rooms) || 0,
        // v7.0 — pre-v7 unit counts that can NEVER be silently converted (counts have no marker
        // positions; drying-mat units are not m²). Present only when a legacy job carries them,
        // always with a hard flag. Gone once Jordan places the markers / enters the m².
        ...(Object.keys(legacyEquip).length ? { equipment_legacy: legacyEquip } : {}),
        // v7.0 item 9 — named containment zones (multi-room zones consolidated at the source;
        // per-room containment_count is retained for backward compatibility).
        containment_zones: cz.zones,
        prv_areas: parseFloat(property.prv_areas) || 0,
        // v8.3 — the choice itself, then the old keys derived from it for older readers.
        contents: contentsOf(property),
        ...contentsAliases(contentsOf(property)),
        waste_method: wasteOf(property) || null,
        skip_bin: wasteOf(property) === "skip", asbestos_testing: !!property.asbestos_testing,
        // v7.7 — how many asbestos identification tests (suspect linings, pre-cutting). The engine prices
        // asbestos_tests x asbestos_test_each; 0 = count to be confirmed on site (a quantity-0 line).
        asbestos_tests: property.asbestos_testing ? (parseFloat(property.asbestos_tests) || 0) : 0,
        // v5.0 — the void is a ROOM. This block is OMITTED ENTIRELY on a clean job. It survives
        // only while a legacy job still has roof-void shapes sitting outside a void room, so that
        // migrating cannot silently drop a quantity; whenever it appears, a hard ERROR flag
        // appears with it telling Jordan to move those shapes into an explicit void room.
        // Deleting the data instead of exporting it would be the silent-loss failure this whole
        // cycle exists to prevent — so it is omitted only when there is genuinely nothing in it.
        ...(pt.decon_m2 > 0 || pt.insBatts > 0 || pt.insBlown > 0 ? {
          roof_void_LEGACY_UNMIGRATED: {
            decon_m2: round2(pt.decon_m2), decon_mode: property.roof_void_mode,
            insulation_batts_m2: round2(pt.insBatts), insulation_blown_m2: round2(pt.insBlown),
            shapes: pt.roofWorking.shapes, working: pt.roofWorking.working,
          },
        } : {}),
        floor_protection_m2: round2(pt.floorProt),   // SUMMED across every floor
        // v6.0 item 3 — AUTHORITATIVE insulation-removal quantity. Already de-duplicated: the
        // geometric UNION per floor and per type of every insulation-flagged shape, whether it
        // came from a strip-ceiling or a roof-void shape. PRICE THIS. The per-room
        // insulation_batts_m2 / insulation_blown_m2 on void rooms are AUDIT ONLY and will
        // double-charge the overlap if summed — they are the un-netted per-room contributions.
        // v7.5 item 3 — wall-cavity insulation, summed over rooms. SEPARATE from insulation_removal
        // below: never add it into total_m2 / batts_m2 / blown_in_m2.
        wall_insulation_removal_m2: round2(exportRows.reduce((a, r) => a + (r.wallInsulM2 || 0), 0)),
        insulation_removal: { ...ins,
          _note: "AUTHORITATIVE and ALREADY NETTED (geometric union per floor, per type, with near-coincident edges snapped). Price total_m2 / batts_m2 / blown_in_m2 from HERE. NEVER derive insulation by summing the per-room insulation_batts_m2 / insulation_blown_m2 figures. Those exist ONLY on void rooms, so they OMIT every insulation-flagged strip-ceiling shape outside a void room — summing them UNDER-charges, and does so silently. Within a single void room they are also a plain per-shape sum, so two overlapping shapes there OVER-charge. The error runs in both directions depending on the markup, which is exactly why the netted figure here is the only pricing basis.",
        },
      },
      flags: [
        // v7.5 item 7 — the choice is required; export proceeds with ch: null, loudly.
        ...(chOfProperty(property) === null
          ? [mkFlag("CH_FLAG_NOT_SET", "FLAG", 'FLAG — "Claims Hero job?" is NOT SET in the job header (next to the job name). Exported as property.ch: null / rate_variant: null — the CH electrical and plumbing rates cannot be selected until you choose Yes or No. It is never inferred from the client or project name.')]
          : []),
        ...(property.contents_mapped && hasContents(property)
          ? [mkFlag("CONTENTS_CONFIRM_MAPPING", "FLAG", "FLAG — contents were set before the base and options lists existed and have been carried across. Check the Contents base and options, then press Confirm.")]
          : []),
        ...(!wasteOf(property) && exportRows.some((r) => ["wall_strip", "ceiling_strip", "floor_strip", "cabinetry"].some((k) => r.counts[k] > 0))
          ? [mkFlag("WASTE_METHOD_NOT_SET", "FLAG", "FLAG — strip-out is drawn and no waste method is set (skip bin, waste trailer or van to workshop).")]
          : []),
        // v7.7 — testing ticked but no count: the quote can only carry a quantity-0 line.
        ...(property.asbestos_testing && !(parseFloat(property.asbestos_tests) > 0)
          ? [mkFlag("ASBESTOS_TEST_COUNT_NOT_SET", "FLAG", "FLAG — Asbestos testing is ticked but the number of tests is not set. Exported as asbestos_tests: 0, so the quote carries the test line at quantity 0 (count confirmed on site). Enter the count in Property scope.")]
          : []),
        ...(shapes.some((s) => s.room == null && !catById(s.cat)?.propertyScope)
          ? [mkFlag("UNASSIGNED_SHAPES", "ERROR", "UNASSIGNED shapes present — reassign before pricing")] : []),
        // v7.0 item 8 — markers with no room would export counts against no room (orphan lines).
        ...(eq.unassigned > 0
          ? [mkFlag("UNASSIGNED_MARKERS", "ERROR", `ERROR — ${eq.unassigned} equipment marker(s) have NO ROOM. Select each marker and assign its room — an unassigned marker's count reaches the quote as an orphan line.`)] : []),
        // v7.0 item 8 — heat mats m² is REQUIRED on every drymatic marker; blank contributes 0.
        ...(eq.heatUnset > 0
          ? [mkFlag("HEAT_MATS_NOT_SET", "ERROR", `ERROR — ${eq.heatUnset} Drymatic boost marker(s) have NO heat mats m² entered. The marker counts, but its heat-mat area is contributing ZERO — enter the m² on each marker.`)] : []),
        // v7.0 — legacy unit counts riding along from a pre-v7 job. Never silently dropped,
        // never silently converted; Jordan places markers / enters m² and they disappear.
        ...(Object.keys(legacyEquip).length
          ? [mkFlag("EQUIPMENT_LEGACY_COUNTS", "ERROR", `ERROR — this job carries pre-v7.0 equipment unit counts (${Object.entries(legacyEquip).map(([k, v]) => `${k}=${v}`).join(", ")}) which CANNOT be auto-converted (counts have no positions; drying-mat units are not m²). They are exported under property.equipment_legacy. Place the equivalent markers / enter drying mats m², then clear the old values via a fresh save — do not price both.`)] : []),
        // v7.8 item 10(c) — an isolation tick with no count. quantify_quote.py hard-errors on it (the
        // v7.09 ENGINE-COUNT sentinel); catching it here puts it on screen before export.
        ...exportRows.filter((r) => !r.isUnassigned).flatMap((r) => [
          ...(r.elecIso && !(r.elecFittings > 0)
            ? [mkFlag("ISO_COUNT_MISSING", "ERROR", `ERROR — ${r.name}: electrical isolation is ticked but the fittings count (EF) is ${r.elecFittings || 0}. Enter the number of fittings on linings being stripped, or untick EL — the engine will not price a tick without a count.`,
                { room: r.name, floor: floors.find((f) => f.id === r.floorId)?.name || "" })] : []),
          ...(r.plumbIso && !(r.plumbFixtures > 0)
            ? [mkFlag("ISO_COUNT_MISSING", "ERROR", `ERROR — ${r.name}: plumbing isolation is ticked but the fixtures count (PF) is ${r.plumbFixtures || 0}. Enter the number of fixtures, or untick PL — the engine will not price a tick without a count.`,
                { room: r.name, floor: floors.find((f) => f.id === r.floorId)?.name || "" })] : []),
        ]),
        // v7.8 item 10(a) — a void room carrying the per-fitting electrical tick (saved before v7.8).
        // Never silently cleared: it still exports, and this says to use board isolation instead.
        ...exportRows.filter((r) => r.voidType && r.elecIso)
          .map((r) => mkFlag("VOID_ROOM_FITTING_ISO", "FLAG",
            `FLAG — ${r.name}: a void room has the per-fitting electrical isolation tick (EL). Void rooms take circuit board isolation instead (BMLJ00830/00831): untick EL and tick "Board iso".`,
            { room: r.name, floor: floors.find((f) => f.id === r.floorId)?.name || "" })),
        // v7.8 item 3 — a finding with no room cannot be matched to its report section.
        ...(findings.some((x) => x.room == null)
          ? [mkFlag("FINDING_NO_ROOM", "FLAG", `FLAG — ${findings.filter((x) => x.room == null).length} assessment-finding marker(s) have NO ROOM. Select each and assign its room, so the report check can match it.`)] : []),
        // v7.8 item 10(b) — a name with an unclosed bracket was cut ("Living Room (N", BMLJ00831).
        ...rooms.filter((r) => nameHasUnclosedBracket(r.name))
          .map((r) => mkFlag("ROOM_NAME_UNCLOSED_BRACKET", "FLAG",
            `FLAG — room "${r.name}" has an unclosed bracket. Was the name cut off? Correct it before export — the quote prints it as typed.`,
            { room: r.name, floor: floors.find((f) => f.id === r.floorId)?.name || "" })),
        // v7.0 item 1 — floor covering is REQUIRED on floor-strip scope; never defaulted.
        ...roomRows().filter((r) => r.floorCovUnset)
          .map((r) => mkFlag("FLOOR_COVERING_NOT_SET", "ERROR",
            `ERROR — ${r.name}: floor-strip drawn with NO floor covering selected. Select the covering on each floor-strip shape — the strip rate depends on it, and the engine will not guess.`,
            { room: r.name, floor: floors.find((f) => f.id === r.floorId)?.name || "" })),
        ...roomRows().filter((r) => r.floorCovMixed)
          .map((r) => mkFlag("FLOOR_COVERING_MIXED", "FLAG",
            `FLAG — ${r.name}: floor-strip shapes carry MORE THAN ONE covering type. The room exports the area-dominant type (${r.floorCovDetail}); check that is what should price, or split the room.`,
            { room: r.name, floor: floors.find((f) => f.id === r.floorId)?.name || "" })),
        // Job-wide "nothing is calibrated at all". Per-floor gaps are reported separately below,
        // so adding an uncalibrated second floor never invalidates a calibrated first one.
        ...(!floors.some((f) => f.scale)
          ? [mkFlag("NOT_CALIBRATED", "ERROR", "NOT CALIBRATED — quantities invalid")] : []),
        // v5.0 per-floor guards. Only emit once a job genuinely has more than one floor, so a
        // single-floor v4.x job still exports byte-identically to v4.2.
        ...(floors.length > 1
          ? floors.filter((f) => !f.scale && shapes.some((s) => s.floorId === f.id))
              .map((f) => mkFlag("FLOOR_NOT_CALIBRATED", "ERROR",
                `ERROR — floor "${f.name || f.id}" has markup but NO CALIBRATION. Its quantities are invalid; calibrate that floor's plan.`,
                { floor: f.name || "" }))
          : []),
        // A floor carrying markup but never labelled — rooms would export floor:"" and the quote
        // could not say which storey they are on. Never auto-named, so it must be flagged.
        ...(floors.length > 1
          ? floors.filter((f) => !f.name?.trim() && (rooms.some((r) => r.floorId === f.id) || shapes.some((s) => s.floorId === f.id)))
              .map(() => mkFlag("FLOOR_NOT_LABELLED", "ERROR",
                `ERROR — a floor has markup but NO LABEL. Type its label (e.g. G / L1 / L2) — the app never names a floor for you.`,
                { floor: "" }))
          : []),
        // v5.0 — legacy roof-void shapes still outside a void room. NOT auto-migrated: creating a
        // void room would mean the app choosing its TYPE, and ceiling-vs-roof is a fact about the
        // building that only Jordan knows. Guessing it would set the wrong decon rate.
        ...(pt.decon_m2 > 0 || pt.insBatts > 0 || pt.insBlown > 0
          ? [mkFlag("ROOF_VOID_UNMIGRATED", "ERROR",
              `ERROR — ${round2(pt.decon_m2)} m² of roof-void decon is NOT inside a roof void room, so it is exported under property.roof_void_LEGACY_UNMIGRATED instead of against a floor and will read as an orphan line. On the floor it belongs to, use "+ Add roof void room", then reassign those shapes to it via the room selector. Existing shapes are never silently rebound — only you can say which room and floor they belong to.`)]
          : []),
        // v6.0 item 3 — batts and blown-in cannot both come out of the same square metre.
        ...(ins.cross_type_overlap
          ? [mkFlag("INSULATION_CROSS_TYPE_OVERLAP", "ERROR",
              `ERROR — insulation shapes of DIFFERENT types (batts vs blown-in) OVERLAP by ${round2(ins.batts_m2 + ins.blown_in_m2 - ins.total_m2)} m². The same area cannot have both removed, so one of them is wrong. total_m2 (${ins.total_m2}) is the union of everything and is safe to price; the batts/blown-in SPLIT is NOT — those two figures sum to more than the total, and they price differently. Fix the markup before relying on the split.`)]
          : []),
        // v6.0 — ceiling_void rooms are RETIRED. Existing ones are flagged, never silently
        // rebound or deleted: their decon belongs on strip-ceiling shapes now, and only Jordan
        // can decide how that scope should be redrawn.
        ...rooms.filter((r) => RETIRED_VOID_TYPES.has(r.void_type))
          .map((r) => mkFlag("CEILING_VOID_RETIRED", "ERROR",
            `ERROR — room "${r.name || "(unnamed)"}" is a CEILING VOID, which v6.0 retired. A ceiling void between storeys is now scoped with the strip-ceiling shape and its insulation option, not as its own room. Re-draw that scope and delete this room. Its quantities are still exported — nothing has been silently moved or dropped.`,
            { room: r.name || "", floor: floors.find((f) => f.id === r.floorId)?.name || "" })),
        // A void room with no name typed — it would export name:"" and the quote could not
        // identify it. Never auto-named, so it must be flagged.
        ...rooms.filter((r) => r.void_type && !r.name?.trim())
          .map((r) => mkFlag("VOID_ROOM_NOT_NAMED", "ERROR",
            `ERROR — a ${r.void_type === "roof_void" ? "roof" : r.void_type === "subfloor" ? "subfloor" : "ceiling"} void room has NO NAME. Type one — the app never names a room for you.`,
            { room: "", floor: floors.find((f) => f.id === r.floorId)?.name || "" })),
        // A room NAMED like a void but with no void_type is an ordinary room. Flag it rather than
        // reinterpret it — inferring scope from a room name is the BMLJ00685 A6 defect class.
        ...rooms.filter((r) => !r.void_type && /\bvoid\b/i.test(r.name || ""))
          .map((r) => mkFlag("ROOM_NAMED_VOID_NO_TYPE", "FLAG",
            `FLAG — "${r.name}" is named like a void but has NO void_type, so it prices as an ORDINARY room. If it is a void, delete it and re-add it with + Add void room. The engine never infers a void from a name.`,
            { room: r.name, floor: floors.find((f) => f.id === r.floorId)?.name || "" })),
        ...roomRows().filter((r) => r.voidType && r.counts.roof_void_decon > 0 && property.roof_void_mode === "none")
          .map((r) => mkFlag("VOID_DECON_MODE_NONE", "FLAG",
            `FLAG — void room "${r.name}" has ${round2(r.counts.roof_void_decon)} m² drawn but Roof void decon is set to "None". The area is exported, NOT zeroed — reconcile before pricing.`,
            { room: r.name, floor: floors.find((f) => f.id === r.floorId)?.name || "" })),
        // v7.9 item 15a/15b (BMLJ00849)
        ...roomRows().filter((r) => r.voidAffectedUnset)
          .map((r) => mkFlag("VOID_AFFECTED_NOT_SET", "FLAG",
            `FLAG — void room "${r.name}": Roof void decon is "Visibly affected only" but no visibly affected area is entered on the room, so the WHOLE drawn ${round2(r.voidWork.decon_drawn_m2)} m² is exported as decon_m2. Type the visibly affected m² on the void room.`,
            { room: r.name, floor: floors.find((f) => f.id === r.floorId)?.name || "" })),
        ...roomRows().filter((r) => r.voidAffectedOver)
          .map((r) => mkFlag("VOID_AFFECTED_EXCEEDS_DRAWN", "FLAG",
            `FLAG — void room "${r.name}": the visibly affected area (${r.voidWork.decon_m2} m²) is MORE than the drawn void (${r.voidWork.decon_drawn_m2} m²). Exported as entered — check it.`,
            { room: r.name, floor: floors.find((f) => f.id === r.floorId)?.name || "" })),
        ...shapes.filter((s) => contThin(s) && !s.onWall).map((s) => {
          const r = rooms.find((x) => x.id === s.room);
          return mkFlag("CONTINGENT_THIN_NOT_WALL", "FLAG",
            `FLAG — ${r ? `"${r.name}"` : "an unassigned"} contingent strip is under ${CONT_THIN_M * 1000} mm wide and exports its PLAN area (${round2(qtyOf(s) || 0)} m²). If it marks a wall, select it and tick "On wall (full height)".`,
            r ? { room: r.name, floor: floors.find((f) => f.id === r.floorId)?.name || "" } : undefined);
        }),
        ...roomRows().filter((r) => r.floorMismatch)
          .map((r) => mkFlag("ROOM_FLOOR_MISMATCH", "ERROR",
            `ERROR — ${r.name}: contains shapes drawn on a different floor to the room itself. Those shapes' coordinates and scale disagree — reassign them, do not price this room.`,
            { room: r.name, floor: floors.find((f) => f.id === r.floorId)?.name || "" })),
        // ---- v4.0 D1.6 hard-error validations. A quantity that is not physically plausible must
        // never leave the app silently: every one of these passed every downstream gate before.
        // v7.5 item 6 — the full-strip signature is EXPECTED to net to <= 0: non-blocking, own code.
        ...roomRows().filter((r) => r.fullStrip)
          .map((r) => mkFlag("C2_FULL_STRIP_SIGNATURE", "FLAG",
            `FLAG — ${r.name}: Condition 2 is 0 because wall AND ceiling are both stripped (stripped ${round2((r.counts.wall_strip||0)+(r.counts.ceiling_strip||0)+(r.counts.floor_strip||0))} m² ≥ C2 surface ${r.c2.surface_m2} m²) — full-strip signature, nothing left to surface-clean. CONFIRM this room is not a double-height space; if it is, set a per-shape height override (c2H) instead.`,
            { room: r.name, floor: floors.find((f) => f.id === r.floorId)?.name || "" })),
        // Unchanged meaning (stable code): net <= 0 WITHOUT the full-strip signature.
        ...roomRows().filter((r) => r.any && r.c2 && r.c2.shapes.length && r.c2.net_m2 <= 0 && !r.fullStrip)
          .map((r) => mkFlag("C2_NET_NOT_POSITIVE", "ERROR",
            `ERROR — ${r.name}: Condition 2 NET is ${r.c2.net_m2} m² (<= 0). Stripped area (${round2((r.counts.wall_strip||0)+(r.counts.ceiling_strip||0)+(r.counts.floor_strip||0))} m²) meets or exceeds the computed C2 surface (${r.c2.surface_m2} m²). This is the double-height / stairwell signature — set a per-shape height override (c2H) or supply a manual C2 total. DO NOT PRICE THIS AS ZERO.`,
            { room: r.name, floor: floors.find((f) => f.id === r.floorId)?.name || "" })),
        // v7.10 (Jordan 14 Dec 2026, BMLJ00879): the C2_SURFACE_OVER_STRIPPED flag (C2 surface over 6x the stripped
        // area) is REMOVED. It only ever fired on the intended scope (whole-room clean, local strip). The code is retired,
        // never reused.
        ...roomRows().filter((r) => r.any && r.c2 && r.c2.shapes.length && r.c2NeedsHeight && !r.chSet)
          .map((r) => mkFlag("C2_NO_CEILING_HEIGHT", "ERROR",
            `ERROR — ${r.name}: Condition 2 zone drawn with NO ceiling height set. The surface has been computed at the 2.4 m default — set the real height or confirm 2.4 is correct.`,
            { room: r.name, floor: floors.find((f) => f.id === r.floorId)?.name || "" })),
        // v7.11 — a ceiling height of blank / 0 / text silently priced at 2.4 m (BMLJ00867, 10 Dec 2026:
        // a master bedroom saved as 0 after being 2.4). C2 rooms are already caught above.
        ...roomRows().filter((r) => r.any && !r.isUnassigned && !r.chSet && !(r.c2 && r.c2.shapes.length && r.c2NeedsHeight)
          // v8.3 — a room holding only one-surface cleans (a soffit, a deck) needs no height
          && shapes.some((s) => s.room === r.roomId && !(s.cat === "condition2" && (s.c2Surfaces === "ceiling" || s.c2Surfaces === "floor"))))
          .map((r) => mkFlag("CEILING_HEIGHT_NOT_SET", "ERROR",
            `ERROR — ${r.name}: ceiling height is not set (blank, 0 or not a number). Wall heights and areas have been computed at the 2.4 m default — set the real height.`,
            { room: r.name, floor: floors.find((f) => f.id === r.floorId)?.name || "" })),
        // v8.2 — WALL_PAIR_INCOMPLETE and WALL_PAIR_NO_OWNER are retired with hand pairing; codes are never reused.
        // v7.5 item 5 — a barrier whose length cannot be computed (its floor is uncalibrated).
        ...exportRows.filter((r) => (r.barriers || []).some((b) => b.length_m == null))
          .map((r) => mkFlag("CONTAINMENT_LENGTH_MISSING", "FLAG",
            `FLAG — ${r.name}: ${r.barriers.filter((b) => b.length_m == null).length} containment barrier(s) have NO LENGTH (the floor is not calibrated). They export length_m null and will price as STANDARD — calibrate the floor so the > 1.5 m large-format cut can be applied.`,
            { room: r.name, floor: floors.find((f) => f.id === r.floorId)?.name || "" })),
        ...roomRows().filter((r) => r.cabMissingH)
          .map((r) => mkFlag("CABINETRY_NO_HEIGHT", "ERROR",
            `ERROR — ${r.name}: cabinetry drawn with NO height selected. Cabinetry prices on FACE area (perimeter x height) — a footprint cannot be priced.`,
            { room: r.name, floor: floors.find((f) => f.id === r.floorId)?.name || "" })),
      ],
    };
  };

  // v6.0 item 4 — STRUCTURED FLAGS.
  // `code` is the stable machine key: assert on it, NEVER on `message`. Message prose gets
  // reworded (three were reworded during the v6.0 build alone, one of them in the same session
  // that introduced it), and an assertion keyed to prose breaks on a change that looks purely
  // cosmetic from the app side.
  // `severity` uses the app's own long-standing vocabulary, matching the message prefixes:
  //   "ERROR" — do not price this; something is wrong or missing.
  //   "FLAG"  — price it, but a human should look first.
  // `room` / `floor` are present where the flag is attributable to one. `floor` is the floor's
  // TYPED label, so it is "" precisely when FLOOR_NOT_LABELLED fires — use floors[] order there.
  const mkFlag = (code, severity, message, extra) => ({ code, severity, message, ...(extra || {}) });

  return { wallPairs, scaleOfFloor, scaleOf, wallInsulationOn, fmt, chOf, roomCH, wallEffHeight, lenOf, cabHOf, cabFaceOf, qtyOf, shapeLabel,
           roomRows, computePropertyTotals, computeInsulationRemoval, computeEquipment, computeContainmentZones,
           computeFindings, scopeLegendEntries, markerLegendEntries, round2, buildExport, mkFlag };
}
