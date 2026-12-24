import React, { useState, useRef, useEffect, useCallback } from "react";
import { flushSync } from "react-dom";
import NumField from "./NumField.jsx";
import { flushNumFields } from "./numText.js";
import { listJobs, getJob, putJobIfUnchanged, deleteJob as dbDeleteJob, getImageBlob, putImageBlob, deleteImageBlob, imageKeyFor, dataURLToBlob, blobToDataURL } from "./db.js";
// v7.0 item 8 — equipment marker icons (CO 2026-08-27, supplied in _Artifact and HTML App
// Masters/assets/, downscaled to 96px before bundling).
import iconSplitAcInsitu from "./assets/icon_split_ac_decon_insitu.png";
import iconSplitAcDecomm from "./assets/icon_split_ac_decommission.png";
import iconAfd from "./assets/icon_afd.png";
import iconDehum from "./assets/icon_dehumidifier.png";
import iconDrymatic from "./assets/icon_drymatic_boost.png";
// v7.8 — window-type AC marker (item 7) and the five assessment-finding markers (item 3)
import iconWindowAc from "./assets/icon_window_ac.svg";
import iconFindMoisture from "./assets/icon_finding_moisture.svg";
import iconFindAir from "./assets/icon_finding_fungal_room_air.svg";
import iconFindCavity from "./assets/icon_finding_fungal_cavity.svg";
import iconFindSurface from "./assets/icon_finding_fungal_surface.svg";
import iconFindThermal from "./assets/icon_finding_thermal.svg";
import iconFindWater from "./assets/icon_finding_water_damage.svg";     // v7.11 (PA-2026-12-11-06)
import iconFindMould from "./assets/icon_finding_mould_growth.svg";
import { ringColour } from "./dimErase.js";                              // v7.11 (PA-2026-12-14-04)
import { makeClaudeApi } from "./claudeApi.js";
import { CATS, LEFT_BAR_CATS, catById, keepDrawnShape, INSULATION_CATS, DEFAULT_PROPERTY, FLOOR_COVERINGS, floorCovById, MARKER_KINDS as MARKER_KINDS_BASE,
         FIRST_FLOOR_ID, newFloor, migrateFloors, migrateProperty, migrateProjectFile, reexportFromProject, ReexportError, APP_VERSION, makeQuantities, CONTENTS_BASES, CONTENTS_OPTIONS, WASTE_METHODS, contentsStored, contentsOf, setContentsBase, toggleContentsOption, hasContents, wasteOf,
         FINDING_KINDS as FINDING_KINDS_BASE, CONTAIN_METHODS, containMethodOf, CONTAIN_DASH, voidBadge, isArea } from "./quantities.js";
import { toolForKey, isTypingTarget, buildChangeRequest } from "./appTools.js";
import { setPaired, setCavityOwner } from "./wallPairs.js";
import * as I from "./interact.js";

const FILL_OPACITY = 0.35;

// Wall-strip removal-height options. 'full' means "use the room's ceiling height".
const HEIGHTS = [
  { value: "full", label: "Full height" },
  { value: 1.2,    label: "1200 mm" },
  { value: 0.6,    label: "600 mm" },
  { value: 0.3,    label: "300 mm" },
];
const INSULATION_TYPES = [
  { value: "batts",    label: "Batts" },
  { value: "blown_in", label: "Blown-in fill" },
];
const ROOF_VOID_MODES = [
  { value: "none",             label: "None" },
  { value: "all_surfaces",     label: "All surfaces" },
  { value: "visibly_affected", label: "Visibly affected only" },
];
// Cabinetry face-height presets (D1.4, Jordan ruling 26 Jul 2026 — perimeter × height).
// "" = not yet selected (validation flag); "custom" is a UI-only sentinel, never priced itself.
const CAB_HEIGHTS = [
  { value: "0.9", label: "Base 0.9 m" },
  { value: "2.1", label: "Tall 2.1 m" },
  { value: "2.4", label: "Full 2.4 m" },
];

// v7.0 item 8 — marker kinds are defined (without icons) in quantities.js; the icons are a UI
// concern and are attached here.
const MARKER_ICONS = {
  split_ac_decon_insitu: iconSplitAcInsitu, split_ac_decommission: iconSplitAcDecomm,
  afd: iconAfd, dehumidifier: iconDehum, drymatic_boost: iconDrymatic, window_ac: iconWindowAc,
  finding_moisture: iconFindMoisture, finding_fungal_room_air: iconFindAir, finding_fungal_cavity: iconFindCavity,
  finding_fungal_surface: iconFindSurface, finding_thermal: iconFindThermal,
  finding_water_damage: iconFindWater, finding_mould_growth: iconFindMould,
};
const MARKER_KINDS = MARKER_KINDS_BASE.map((k) => ({ ...k, icon: MARKER_ICONS[k.id] }));
const FINDING_KINDS = FINDING_KINDS_BASE.map((k) => ({ ...k, icon: MARKER_ICONS[k.id], finding: true }));
// Placement, drawing and hit-testing treat both families the same; only equipment ever counts.
const ALL_MARKER_KINDS = [...MARKER_KINDS, ...FINDING_KINDS];
const markerKindById = (id) => ALL_MARKER_KINDS.find((k) => k.id === id);
// v7.3 — markers have a fixed PLAN size, not a fixed screen size. v7.0 rendered them at 26
// screen px, so zooming out on a large plan made them swallow rooms and walls, and the export
// sized them off the image width (worse again). A marker now occupies MARKER_SIZE_M of real
// floor via the floor's calibration — it scales exactly like the rooms it sits in, on screen
// and in every exported image. Uncalibrated floors fall back to a fixed image-pixel size.
// v7.4 — Jordan: 0.6 m still hid room detail. Size is now a per-browser preference (S/M/L) with a
// much smaller default, and the disc behind the icon is translucent so linework shows through.
const MARKER_SIZES_M = { S: 0.22, M: 0.32, L: 0.45 };
const MARKER_SIZE_DEFAULT = "M";
const MARKER_FALLBACK_PX = 40;
const MARKER_MIN_SCREEN_PX = 14;   // never smaller than this on screen — stays clickable when zoomed far out


// v7.1 — remember cosmetic panel state per browser (collapsed sections, last category, covering
// default). Never job data — that lives in IndexedDB. Any failure falls back to defaults.
const UI_PREFS_KEY = "bml-markup-ui-prefs-v1";
const loadUiPrefs = () => { try { return JSON.parse(localStorage.getItem(UI_PREFS_KEY)) || {}; } catch { return {}; } };
const BUILD_DATE = typeof __BUILD_DATE__ !== "undefined" ? __BUILD_DATE__ : "";


export default function App() {
  const [view, setView] = useState("home"); // home | editor
  const [index, setIndex] = useState([]);
  const [jobId, setJobId] = useState(null);
  const [storageOk] = useState(typeof window !== "undefined" && !!window.indexedDB);
  const [saveState, setSaveState] = useState("idle"); // idle | dirty | saving | saved | error
  const [busy, setBusy] = useState(false);

  // image + view
  const [img, setImg] = useState(null); // {src, w, h}
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  // job + rooms
  const [jobName, setJobName] = useState("");
  const [rooms, setRooms] = useState([]); // {id, name, ch, plumbIso, elecIso}
  const [activeRoom, setActiveRoom] = useState(null);
  // tools
  const [tool, setTool] = useState("select");
  const [activeCat, setActiveCat] = useState(() => (catById(loadUiPrefs().activeCat) ? loadUiPrefs().activeCat : "floor_strip"));
  const [wallHgt, setWallHgt] = useState("full"); // default removal height for NEW wall_strip lines
  const [wallCornice, setWallCornice] = useState(false);
  const [wallSkirting, setWallSkirting] = useState(false);
  const [wallSkirtingOnly, setWallSkirtingOnly] = useState(false);
  const [wallInsulation, setWallInsulation] = useState(false);   // v7.5 item 3 — default for NEW wall lines
  const [roofInsulation, setRoofInsulation] = useState(false);
  const [roofInsulationType, setRoofInsulationType] = useState("batts");
  const [cabHgt, setCabHgt] = useState("");        // default cabH for NEW cabinetry shapes: "" | "0.9" | "2.1" | "2.4" | "custom"
  const [cabHgtCustom, setCabHgtCustom] = useState("");
  const [floorCov, setFloorCov] = useState(() => (floorCovById(loadUiPrefs().floorCov) ? loadUiPrefs().floorCov : ""));    // default covering for NEW floor-strip shapes ("" = not chosen)
  const [containMethod, setContainMethod] = useState("zip_wall");   // v7.8 item 6 — default for NEW containment lines
  const [noDims, setNoDims] = useState(false);
  // v7.11 (PA-2026-12-14-04) — dimension-label eraser: boxes saved on the floor (floor.eraseBoxes)
  const [ocrMsg, setOcrMsg] = useState("");
  const [ocrBusy, setOcrBusy] = useState(false);
  const [eraseDraft, setEraseDraft] = useState(null);                      // v7.8 item 4 — Tier 1 no-dimensions overlay export (default off)
  const [requestOpen, setRequestOpen] = useState(false);            // v7.8 item 2 — "Request a change" dialog
  const [requestText, setRequestText] = useState("");
  const [isolate, setIsolate] = useState(false);   // v7.1 — dim every room except the active one (cosmetic only)
  const [jobQuery, setJobQuery] = useState("");    // v7.1 — home-screen job filter
  // shapes
  const [shapes, setShapes] = useState([]);
  // v8.0 — ONE selection for shapes and markers: an array of keys, "s:<id>" / "m:<id>" (interact.js).
  // selId / selMarkerId are the single-item view of it that the side panel edits.
  const [selection, setSelection] = useState([]);
  const selId = I.onlyShapeId(selection), selMarkerId = I.onlyMarkerId(selection);
  const setSelId = (id) => setSelection(id == null ? [] : [I.sKey(id)]);
  const setSelMarkerId = (id) => setSelection(id == null ? [] : [I.mKey(id)]);
  const [history, setHistory] = useState(I.emptyHistory);   // undo AND redo
  // v7.0 — equipment markers: {id, kind, room, floorId, x, y, heatMatsM2?}. Flat + floor-tagged
  // exactly like shapes. selMarkerId is a SEPARATE selection channel from selId so shape and
  // marker selection can never point at each other's ids.
  const [markers, setMarkers] = useState([]);
  const [activeMarkerKind, setActiveMarkerKind] = useState(MARKER_KINDS[0].id);
  // v7.0 item 6 — instructions modal: shown once per NEW job, acknowledged explicitly.
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  // floors (v5.0) — calibration and plan image are PER FLOOR; plans are routinely at
  // different scales, so a job-wide scale would be silently wrong on every floor but one.
  const [floors, setFloors] = useState(() => [newFloor(FIRST_FLOOR_ID)]);
  const [activeFloor, setActiveFloor] = useState(FIRST_FLOOR_ID);
  // calibration
  const [calInput, setCalInput] = useState("");
  const [calUnit, setCalUnit] = useState("m");
  const [measure, setMeasure] = useState(null);
  // property-wide scope (v3.2 — quantities/checkboxes only, never priced)
  const [property, setProperty] = useState(DEFAULT_PROPERTY);
  // visibility toggles (cosmetic only — canvas display, never affects quantities/export)
  const [hiddenCats, setHiddenCats] = useState(() => new Set());
  const [hiddenRooms, setHiddenRooms] = useState(() => new Set());
  // collapsible panel sections (not persisted). Instructions starts COLLAPSED (v7.0 item 6):
  // the text lives in the first-open modal + this section, not permanently on screen.
  const [collapsed, setCollapsed] = useState(() => loadUiPrefs().collapsed || { instructions: true });
  const [markerSize, setMarkerSize] = useState(() => (MARKER_SIZES_M[loadUiPrefs().markerSize] ? loadUiPrefs().markerSize : MARKER_SIZE_DEFAULT));
  const markerSizeM = MARKER_SIZES_M[markerSize] || MARKER_SIZES_M[MARKER_SIZE_DEFAULT];
  useEffect(() => { try { localStorage.setItem(UI_PREFS_KEY, JSON.stringify({ collapsed, activeCat, floorCov, markerSize })); } catch {} }, [collapsed, activeCat, floorCov, markerSize]);
  // export / import modals (copy/paste kept for Cowork paste-in convenience)
  const [exportModal, setExportModal] = useState(null); // {title, hint, text, filename}
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [copyMsg, setCopyMsg] = useState("");

  const wrapRef = useRef(null);
  const innerRef = useRef(null);
  const drag = useRef(null);
  const spaceDown = useRef(false);
  // v8.0 — canvas gesture state (interact.js does the geometry; this only holds what is in flight)
  const gesture = useRef(null);        // { g, sel0, pt } for a select / draw / place drag
  const pointers = useRef(new Map());  // touch points down, for two-finger pan and pinch
  const pasteN = useRef(0);            // pastes since the last copy: each lands a step further out
  const [guides, setGuides] = useState([]);
  const [marquee, setMarquee] = useState(null);
  const [hover, setHover] = useState("default");
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [panning, setPanning] = useState(false);
  const [drawLock, setDrawLock] = useState(false);   // double-click a tool: keep drawing until Esc
  const [areaMode, setAreaMode] = useState("rect");  // v8.0 — how an area is drawn: "rect" (drag a box) or "poly" (point by point)
  const [polyDraft, setPolyDraft] = useState(null);  // the many-sided shape being placed, between clicks
  const idRef = useRef(1);
  const nid = () => idRef.current++;
  const saveTimer = useRef(null);
  const latest = useRef({});   // v7.5 item 1 — this render's handlers (see fresh())
  const commitPendingEdits = () => flushSync(() => flushNumFields());
  const fresh = (name) => (...args) => { commitPendingEdits(); return latest.current[name](...args); };
  // v7.12 — the page action Claude calls; a half-typed number box is committed first, as for the buttons.
  useEffect(() => {
    window.bmlClaude = makeClaudeApi({ version: APP_VERSION, getJob: () => { commitPendingEdits(); return latest.current.claudeJob; } });
    return () => { delete window.bmlClaude; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const loadedRef = useRef(false); // suppress autosave during hydration
  // v7.9 item 16 — savedAt of the stored record this editor last loaded or wrote (null = none yet).
  // persistMeta refuses to write over a record whose savedAt has moved on (a direct store write).
  const storedAtRef = useRef(null);
  const conflictWarned = useRef(false);
  const pendingRescale = useRef(null); // {w,h} of original image when importing a markup-only project
  const taRef = useRef(null);

  // ---------- per-floor calibration (v5.0 phase 2) ----------
  // Two DELIBERATELY different readers of scale, and the distinction is the whole point:
  //   * `scale` / `calLine` below = the ACTIVE floor's. UI chrome only — the calibrate panel,
  //     the measure tool, the canvas overlay, the export-enabled check. Those are all about
  //     the floor currently on screen, so reading the active floor is correct.
  //   * `scaleOf(shape)` = the scale of the floor that shape was DRAWN on. Every quantity
  //     goes through this. Reading the active floor's scale to compute a quantity would
  //     price one floor at another floor's calibration the moment a second floor exists —
  //     the exact silent-mispricing class this cycle has been eliminating.
  const activeFloorRec = floors.find((f) => f.id === activeFloor) || floors[0] || null;
  const calLine = activeFloorRec?.calLine ?? null;
  const eraseBoxes = activeFloorRec?.eraseBoxes || [];
  const scale = activeFloorRec?.scale ?? null;
  const patchFloor = useCallback((floorId, patch) => {
    setFloors((a) => a.map((f) => f.id === floorId ? { ...f, ...(typeof patch === "function" ? patch(f) : patch) } : f));
  }, []);
  // Accept the functional-updater form so the import auto-rescale path keeps working.
  const setCalLine = (v) => patchFloor(activeFloor, (f) => ({ calLine: typeof v === "function" ? v(f.calLine) : v }));
  const setScale = (v) => patchFloor(activeFloor, (f) => ({ scale: typeof v === "function" ? v(f.scale) : v }));
  // v7.5 — all quantity maths lives in quantities.js (pure; shared with the headless re-export).
  const Q = makeQuantities({ jobName, rooms, shapes, markers, floors, activeFloor, property });
  const { scaleOf, wallInsulationOn, fmt, roomCH, qtyOf, shapeLabel, roomRows, computePropertyTotals,
          computeInsulationRemoval, computeEquipment, round2, buildExport } = Q;
  const wallPairList = Q.wallPairs();   // v8.2 — back-to-back strips, shown on the plan and in the panel

  // ---------- home: load job index ----------
  useEffect(() => { if (storageOk) listJobs().then(setIndex).catch(() => setIndex([])); }, [storageOk]);

  // ---------- job lifecycle ----------
  const newJob = () => {
    const id = String(Date.now());
    storedAtRef.current = null; conflictWarned.current = false;
    setJobId(id); setJobName(""); setRooms([]); setActiveRoom(null);
    setShapes([]); setSelection([]); setHistory(I.emptyHistory);
    setMarkers([]);
    setFloors([newFloor(FIRST_FLOOR_ID)]); setActiveFloor(FIRST_FLOOR_ID);
    setImg(null); idRef.current = 1; loadedRef.current = true;
    pendingRescale.current = null;
    setProperty(DEFAULT_PROPERTY);
    setHiddenCats(new Set()); setHiddenRooms(new Set());
    setSaveState("idle"); setView("editor");
    setInstructionsOpen(true);   // v7.0 item 6 — once per NEW job, dismissed with the acknowledge button
  };

  const openJob = async (id) => {
    setBusy(true); loadedRef.current = false;
    const meta = await getJob(id);
    if (!meta) { setBusy(false); alert("Job data missing or corrupted."); return; }
    // v5.0 — migrate in memory ONLY. The stored record is left exactly as it was until the
    // user actually changes something and autosave fires.
    const mig = migrateFloors(meta);
    const af = meta.activeFloor && mig.floors.some((f) => f.id === meta.activeFloor) ? meta.activeFloor : mig.floors[0].id;
    const afRec = mig.floors.find((f) => f.id === af);
    // only the ACTIVE floor's plan is loaded now; the rest load lazily on floor switch
    let src = null;
    if (afRec?.imgW) {
      const blob = await getImageBlob(imageKeyFor(id, af, FIRST_FLOOR_ID));
      if (!blob) alert("Floor plan image missing — re-load the image; markup is intact.");
      else src = await blobToDataURL(blob);
    }
    storedAtRef.current = meta.savedAt ?? null; conflictWarned.current = false;
    setJobId(id); setJobName(meta.name || ""); setRooms(mig.rooms);
    setActiveRoom(mig.rooms.find((r) => r.floorId === af)?.id ?? null);
    setShapes(mig.shapes); setFloors(mig.floors); setActiveFloor(af);
    setMarkers(mig.markers);
    setSelection([]); setHistory(I.emptyHistory);
    setProperty(migrateProperty(meta.property));
    setHiddenCats(new Set()); setHiddenRooms(new Set());
    pendingRescale.current = null;
    idRef.current = Math.max(1, ...(meta.shapes || []).map((s) => s.id + 1), ...(meta.rooms || []).map((r) => r.id + 1), ...(meta.markers || []).map((m) => m.id + 1));
    if (src && afRec?.imgW) {
      setImg({ src, w: afRec.imgW, h: afRec.imgH });
      requestAnimationFrame(() => fitView(afRec.imgW, afRec.imgH));
    } else setImg(null);
    setSaveState("saved"); setBusy(false); loadedRef.current = true; setView("editor");
  };

  // ---------- floors (v5.0) ----------
  // Switching floors swaps only the plan image + viewport. rooms[] and shapes[] are flat and
  // stay put; everything downstream filters on floorId, so nothing is written back on switch
  // and there is no stale-buffer to flush.
  const MAX_FLOORS = 4;
  const switchFloor = async (fid) => {
    if (fid === activeFloor) return;
    const f = floors.find((x) => x.id === fid); if (!f) return;
    setSelId(null); setSelMarkerId(null); setMeasure(null); setTool("select");
    setActiveFloor(fid);
    setActiveRoom(rooms.find((r) => r.floorId === fid)?.id ?? null);
    if (!f.imgW) { setImg(null); return; }
    try {
      const blob = await getImageBlob(imageKeyFor(jobId, fid, FIRST_FLOOR_ID));
      if (!blob) { setImg(null); return; }
      const src = await blobToDataURL(blob);
      setImg({ src, w: f.imgW, h: f.imgH });
      requestAnimationFrame(() => fitView(f.imgW, f.imgH));
    } catch { setImg(null); }
  };
  const addFloor = () => {
    if (floors.length >= MAX_FLOORS) { alert(`Maximum ${MAX_FLOORS} floors per job.`); return; }
    // NO AUTO-NAMING — the label starts empty and Jordan types it.
    const fid = `f${Date.now().toString(36)}`;
    setFloors((a) => [...a, newFloor(fid)]);
    setActiveFloor(fid); setActiveRoom(null); setSelId(null); setImg(null); setTool("select");
  };
  const renameFloor = (fid, name) => patchFloor(fid, { name });
  const moveFloor = (fid, dir) => setFloors((a) => {
    const i = a.findIndex((f) => f.id === fid), j = i + dir;
    if (i < 0 || j < 0 || j >= a.length) return a;
    const out = [...a]; [out[i], out[j]] = [out[j], out[i]]; return out;
  });
  const deleteFloor = async (fid) => {
    if (floors.length <= 1) { alert("A job must have at least one floor."); return; }
    const f = floors.find((x) => x.id === fid);
    const nRooms = rooms.filter((r) => r.floorId === fid).length;
    const nShapes = shapes.filter((s) => s.floorId === fid).length;
    if (!window.confirm(`Delete floor "${f?.name || "(unnamed)"}" and its ${nRooms} room(s) and ${nShapes} shape(s)? This cannot be undone.`)) return;
    const remaining = floors.filter((x) => x.id !== fid);
    setRooms((a) => a.filter((r) => r.floorId !== fid));
    setShapes((a) => a.filter((s) => s.floorId !== fid));
    setMarkers((a) => a.filter((m) => m.floorId !== fid));
    setFloors(remaining);
    if (jobId) { try { await deleteImageBlob(imageKeyFor(jobId, fid, FIRST_FLOOR_ID)); } catch {} }
    if (activeFloor === fid) await switchFloor(remaining[0].id);
  };

  const deleteJob = async (id) => {
    if (!window.confirm("Delete this job and its markup permanently?")) return;
    await dbDeleteJob(id);
    const next = index.filter((j) => j.id !== id);
    setIndex(next);
  };

  const persistMeta = useCallback(async (imgW, imgH) => {
    if (!storageOk || !jobId) return;
    setSaveState("saving");
    try {
      const w = imgW ?? img?.w ?? 0, h = imgH ?? img?.h ?? 0;
      // keep the active floor's stored image size in step with what's on screen
      const outFloors = floors.map((f) => f.id === activeFloor ? { ...f, imgW: w, imgH: h } : f);
      const meta = {
        id: jobId, name: jobName, rooms, shapes, markers, property,
        floors: outFloors, activeFloor,
        // Legacy v4.x mirror — keeps this record readable by the live v4.2 app. Mirrors the
        // FIRST floor only, so once a job genuinely has multiple floors this is a lossy
        // back-read, not a backup. Dropped when v5.0 ships and the live app can read floors[].
        calLine: outFloors[0]?.calLine ?? null, scale: outFloors[0]?.scale ?? null,
        imgW: w, imgH: h,
        savedAt: new Date().toISOString(),
      };
      const w8 = await putJobIfUnchanged(meta, storedAtRef.current);
      if (!w8.ok) {
        setSaveState("conflict");
        if (!conflictWarned.current) {
          conflictWarned.current = true;
          alert("This job was changed outside this tab since you opened it, so this tab did NOT save over it. Your edits in this tab are not saved. Export PROJECT JSON from this tab if you need them, then reopen the job from the list to load the stored version.");
        }
        return;
      }
      storedAtRef.current = meta.savedAt;
      const entry = { id: jobId, name: jobName || "Unnamed job", savedAt: meta.savedAt };
      setIndex((prev) => [entry, ...prev.filter((j) => j.id !== jobId)]);
      setSaveState("saved");
    } catch { setSaveState("error"); }
  }, [storageOk, jobId, jobName, rooms, shapes, markers, floors, activeFloor, property, img]);

  // autosave (debounced) on any markup change.
  // v7.5 item 1 — 1200 ms -> 400 ms: a number box now commits ~120 ms after the last keystroke,
  // so a typed value reaches IndexedDB well inside a second (a reload 1 s after typing restores
  // it). persistMeta writes only the job record, never the plan image, so this is cheap.
  useEffect(() => {
    if (view !== "editor" || !storageOk || !loadedRef.current || !jobId) return;
    setSaveState("dirty");
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => persistMeta(), 400);
    return () => clearTimeout(saveTimer.current);
  }, [shapes, rooms, markers, jobName, floors, property]); // eslint-disable-line

  // v7.5 item 1 — coverage is checked by SELECTOR over the left bar, not a hand-kept list: any
  // numeric box added later that is not a NumField (and not explicitly exempted) shouts in dev.
  useEffect(() => {
    if (!import.meta.env?.DEV) return;
    const stray = document.querySelectorAll('[data-left-bar] input:is([inputmode="decimal"],[inputmode="numeric"],[type="number"]):not([data-numfield]):not([data-numfield-exempt])');
    if (stray.length) console.error(`v7.5 item 1: ${stray.length} numeric box(es) in the left bar do not save as typed — use <NumField>`, stray);
  });

  // v7.5 item 1 — leaving / reloading the page commits any pending number-box edit and saves at once
  // instead of waiting on the autosave debounce.
  useEffect(() => {
    const onLeave = () => { if (view === "editor" && loadedRef.current) fresh("persistMeta")(); };
    window.addEventListener("pagehide", onLeave);
    window.addEventListener("beforeunload", onLeave);
    return () => { window.removeEventListener("pagehide", onLeave); window.removeEventListener("beforeunload", onLeave); };
  }); // re-bind each render so view is fresh

  // ---------- image input (compress -> persist as Blob) ----------
  const loadImageFile = (file) => {
    if (!file || !file.type.startsWith("image/")) return;
    const r = new FileReader();
    r.onload = () => {
      const im = new Image();
      im.onload = async () => {
        let { src, w, h } = normaliseImage(im, r.result);
        const fid = activeFloor;                      // the floor this plan is being loaded into
        setImg({ src, w, h });
        setSelId(null);
        // If a markup-only project was imported, rescale THIS FLOOR's coordinates to this image.
        // pendingRescale is keyed by floor: each floor is re-paired with its own plan separately
        // and they are routinely different sizes.
        const pr = pendingRescale.current?.[fid];
        if (pr && pr.w > 0) {
          const f = w / pr.w;
          const aspectOk = Math.abs(h / w - pr.h / pr.w) < 0.02;
          if (f !== 1) {
            setShapes((prev) => prev.map((s) => (s.floorId ?? fid) !== fid ? s : s.type === "poly" ? { ...s, pts: s.pts.map((q) => ({ x: q.x * f, y: q.y * f })) } : (s.type === "rect"
              ? { ...s, x: s.x * f, y: s.y * f, w: s.w * f, h: s.h * f }
              : { ...s, x1: s.x1 * f, y1: s.y1 * f, x2: s.x2 * f, y2: s.y2 * f })));
            patchFloor(fid, (fl) => ({
              calLine: fl.calLine ? { x1: fl.calLine.x1 * f, y1: fl.calLine.y1 * f, x2: fl.calLine.x2 * f, y2: fl.calLine.y2 * f } : fl.calLine,
              scale: fl.scale ? fl.scale / f : fl.scale,
              ...(fl.eraseBoxes ? { eraseBoxes: fl.eraseBoxes.map((b) => ({ ...b, x: b.x * f, y: b.y * f, w: b.w * f, h: b.h * f })) } : {}),
            }));
          }
          if (!aspectOk) alert("Warning: this image's aspect ratio differs from the original plan — markup may be misaligned. Verify against the plan and re-check calibration with Measure before exporting.");
          delete pendingRescale.current[fid];
        }
        patchFloor(fid, { imgW: w, imgH: h });
        requestAnimationFrame(() => fitView(w, h));
        // persist image blob under THIS floor's key
        if (storageOk && jobId) {
          setSaveState("saving");
          try {
            const blob = dataURLToBlob(src);
            await putImageBlob(imageKeyFor(jobId, fid, FIRST_FLOOR_ID), blob);
            await persistMeta(w, h);
          } catch { setSaveState("error"); }
        }
      };
      im.src = r.result;
    };
    r.readAsDataURL(file);
  };

  // cap dimensions + re-encode large PNGs to JPEG to fit storage comfortably
  const normaliseImage = (im, dataURL) => {
    const MAXDIM = 3000;
    let w = im.naturalWidth, h = im.naturalHeight;
    const needScale = Math.max(w, h) > MAXDIM;
    const needRecode = dataURL.length > 6_000_000;
    if (!needScale && !needRecode) return { src: dataURL, w, h };
    const f = needScale ? MAXDIM / Math.max(w, h) : 1;
    w = Math.round(w * f); h = Math.round(h * f);
    const cv = document.createElement("canvas");
    cv.width = w; cv.height = h;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h);
    ctx.drawImage(im, 0, 0, w, h);
    let out = cv.toDataURL("image/jpeg", 0.85);
    if (out.length > 9_000_000) out = cv.toDataURL("image/jpeg", 0.7);
    return { src: out, w, h };
  };

  useEffect(() => {
    const onPaste = (e) => {
      if (view !== "editor" || importOpen || exportModal) return;
      for (const it of e.clipboardData?.items || []) {
        if (it.type.startsWith("image/")) { loadImageFile(it.getAsFile()); e.preventDefault(); return; }
      }
      // v8.0 — Ctrl+V of shapes copied in this app (any tab or job); each paste lands a step further out
      if (isTypingTarget(e.target) || !img) return;
      const clip = I.parseClip(e.clipboardData?.getData("text/plain"));
      if (clip) { e.preventDefault(); insertCopies(clip.shapes, clip.markers, 14 * ++pasteN.current); }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }); // re-bind each render so jobId is fresh

  const fitView = (w, h) => {
    const el = wrapRef.current; if (!el) return;
    const z = Math.min((el.clientWidth - 40) / w, (el.clientHeight - 40) / h, 2);
    setZoom(z > 0 ? z : 1);
    setPan({ x: (el.clientWidth - w * z) / 2, y: (el.clientHeight - h * z) / 2 });
  };

  // ---------- coordinate helpers ----------
  const toImg = (e) => {
    const r = innerRef.current.getBoundingClientRect();
    return { x: (e.clientX - r.left) / zoom, y: (e.clientY - r.top) / zoom };
  };
  // v6.0 — an undo entry snapshots shapes AND rooms. Deleting a room removes both, so restoring
  // only the shapes would bring them back pointing at a room id that no longer exists, silently
  // turning them into orphans — worse than not undoing at all.
  // v7.1 — an undo entry snapshots ROOMS only when the operation itself mutates rooms
  // (deleteRoom). Every shape draw and even a select-click pushes an entry; typing a room
  // height is NOT an undo step. Snapshotting rooms on every entry meant any Ctrl+Z after a
  // height edit silently rolled the height back to the snapshot ("CH keeps resetting to 2.4"
  // — reproduced: edit 3.1 → undo a shape → 2.7). Restore therefore touches rooms only when
  // the entry carries them.
  const pushUndo = useCallback((withRooms = false) =>
    setHistory((h) => I.histPush(h, { shapes, markers, ...(withRooms ? { rooms } : {}) })), [shapes, rooms, markers]);

  // ---------- pointer handling (v8.0 — select, move, resize and draw as in Google Slides) ----------
  // interact.js holds every rule; these handlers only pass pointer events in and state out.
  const liveShape = (s) => (s.floorId ?? activeFloor) === activeFloor && !hiddenCats.has(s.cat) && !hiddenRooms.has(s.room);
  const liveMarker = (m) => (m.floorId ?? activeFloor) === activeFloor && !hiddenRooms.has(m.room);
  const env = () => ({ shapes, markers, selection, zoom, liveShape, liveMarker, markerRadius: (m) => markerSizePx(m) / 2, newId: nid });
  const modsOf = (e) => ({ shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, alt: e.altKey });
  const showGesture = (r) => {
    setShapes(r.shapes); setMarkers(r.markers); setSelection(r.selection); setMarquee(r.marquee);
    setGuides((cur) => (cur.length || r.guides.length ? r.guides : cur));
  };
  const startGesture = (g, pt) => { gesture.current = { g, sel0: selection, pt }; showGesture({ ...g.base, selection: g.selection, guides: [], marquee: null }); };
  // Esc, a lost pointer or a second finger: the drag never happened.
  const abortGesture = () => {
    const gc = gesture.current; if (!gc) return false;
    gesture.current = null;
    showGesture({ ...I.cancelGesture(gc.g, gc.sel0), guides: [], marquee: null });
    return true;
  };
  const pinchNow = () => { const [a, b] = [...pointers.current.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 }; };

  const onPointerDown = (e) => {
    if (!img) return;
    try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* a pointer the browser no longer tracks: the drag still works inside the canvas */ }
    if (e.pointerType === "touch") {
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.current.size === 2) { abortGesture(); drag.current = { mode: "pinch", ...pinchNow(), zoom, pan: { ...pan } }; return; }
      if (pointers.current.size > 2) return;
    }
    if (tool === "pan" || spaceDown.current || e.button === 1) {
      drag.current = { mode: "pan", sx: e.clientX, sy: e.clientY, p: { ...pan } }; setPanning(true); return;
    }
    if (e.button !== 0) return;
    const pt = toImg(e), mods = modsOf(e);
    if (tool === "select") { startGesture(I.beginSelect(env(), pt, mods), pt); return; }
    if (tool === "draw" && polyDraft) {   // v8.0 — the next point of a many-sided shape, or the click that closes it
      const r = I.polyClick(polyDraft, env(), pt, mods);
      if (r.done) { if (polyDraft.chain) finishChain(r.done, !!r.closed); else finishPoly(r.done); } else setPolyDraft(r.draft);
      return;
    }
    if (tool === "draw") {
      const cat = catById(activeCat);
      // v6.0 item 4 — a roof-void shape binds to a ROOF VOID room, resolved by void_type and
      // never by room name. If there is none it offers to create one; declining aborts the draw
      // rather than producing an unassigned shape that becomes an orphan line in the quote.
      let roomForShape = activeRoom;
      if (cat.id === "roof_void_decon") {
        const rv = ensureRoofVoidRoom();
        if (!rv) return;
        roomForShape = rv.id;
      }
      const s = cat.kind === "fill"
        ? { id: nid(), type: "rect", cat: cat.id, room: roomForShape, floorId: activeFloor, x: pt.x, y: pt.y, w: 0, h: 0,
            ...(INSULATION_CATS.has(cat.id) ? { insulation: roofInsulation, insulationType: roofInsulationType } : {}),
            ...(cat.id === "cabinetry" ? { cabH: cabHgt === "custom" ? cabHgtCustom : cabHgt } : {}),
            // v7.1 — the chip's covering default now actually lands on the shape (v7.0 omitted this)
            ...(cat.id === "floor_strip" ? { floorCov } : {}) }
        : { id: nid(), type: "line", cat: cat.id, room: roomForShape, floorId: activeFloor, x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y,
            ...(cat.id === "wall_strip" ? { hgt: wallHgt, cornice: wallCornice, skirting: wallSkirting, skirtingOnly: wallSkirtingOnly,
                                           insulationRemoval: wallInsulation && !wallSkirtingOnly } : {}),
            ...(cat.id === "containment" ? { containMethod } : {}) };   // v7.8 item 6
      if (areaMode === "poly") {   // point by point: a many-sided area, or a chain of wall lines
        const { x: _x, y: _y, w: _w, h: _h, x1: _x1, y1: _y1, x2: _x2, y2: _y2, ...base } = s;
        setPolyDraft(I.polyBegin(env(), base, pt, mods, { chain: cat.kind !== "fill" }));
        return;
      }
      startGesture(I.beginDraw(env(), s, pt, mods), pt);
      return;
    }
    // v7.0 item 8 — place an equipment marker: one click, fixed size, room = active room.
    // Placement immediately starts a move-drag so a slightly-off click can be corrected in the
    // same gesture; drymatic markers start with heat mats UNSET (flagged, never defaulted).
    if (tool === "marker") {
      const kind = markerKindById(activeMarkerKind);
      const m = { id: nid(), kind: kind.id, room: activeRoom, floorId: activeFloor, x: pt.x, y: pt.y,
                  ...(kind.hasHeatMats ? { heatMatsM2: "" } : {}) };
      startGesture(I.beginPlace(env(), m, pt), pt);
      return;
    }
    // v7.11 — eraser box: drag to add a box (even starting over another one); a plain click on a box removes it
    if (tool === "erase") {
      const hit = eraseBoxes.findIndex((b) => pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h);
      setEraseDraft({ x: pt.x, y: pt.y, w: 0, h: 0 }); drag.current = { mode: "erase", x0: pt.x, y0: pt.y, hit }; return;
    }
    if (tool === "calibrate") { setCalLine({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y }); drag.current = { mode: "cal" }; return; }
    if (tool === "measure")   { setMeasure({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y }); drag.current = { mode: "meas" }; return; }
  };

  const onPointerMove = (e) => {
    if (!img || !innerRef.current) return;
    if (e.pointerType === "touch" && pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const d = drag.current;
    if (d?.mode === "pinch") {
      if (pointers.current.size < 2) return;
      // zoom about where the fingers started, then carry the plan with them
      const n = pinchNow(), r = wrapRef.current.getBoundingClientRect();
      const v = I.zoomAt({ zoom: d.zoom, pan: d.pan }, d.cx - r.left, d.cy - r.top, d.zoom * n.d / d.d);
      setZoom(v.zoom); setPan({ x: v.pan.x + n.cx - d.cx, y: v.pan.y + n.cy - d.cy });
      return;
    }
    if (gesture.current) {
      const r = I.updateGesture(gesture.current.g, env(), toImg(e), modsOf(e));
      gesture.current.g = r.g; showGesture(r);
      return;
    }
    if (!d) {
      if (polyDraft) { setPolyDraft(I.polyHover(polyDraft, env(), toImg(e), modsOf(e))); return; }
      if (tool === "select" && e.pointerType !== "touch") { const c = I.hoverCursor(env(), toImg(e)); if (c !== hover) setHover(c); }
      return;
    }
    if (d.mode === "pan") { setPan({ x: d.p.x + e.clientX - d.sx, y: d.p.y + e.clientY - d.sy }); return; }
    const pt = toImg(e);
    const axis = (p1, p) => (e.shiftKey ? I.constrainAngle(p1, p) : p);
    if (d.mode === "cal") {
      setCalLine((c) => { const p = axis({ x: c.x1, y: c.y1 }, pt); return { ...c, x2: p.x, y2: p.y }; });
    } else if (d.mode === "erase") {
      setEraseDraft(norm(d.x0, d.y0, pt.x, pt.y, {}));
    } else if (d.mode === "meas") {
      setMeasure((c) => { const p = axis({ x: c.x1, y: c.y1 }, pt); return { ...c, x2: p.x, y2: p.y }; });
    }
  };
  const norm = (ax, ay, bx, by, s) => ({ ...s, x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(bx - ax), h: Math.abs(by - ay) });

  const onPointerUp = (e) => {
    pointers.current.delete(e.pointerId);
    const d = drag.current;
    if (d?.mode === "pinch") { if (pointers.current.size < 2) drag.current = null; return; }
    if (gesture.current) {
      const { g, pt } = gesture.current; gesture.current = null;
      const r = I.endGesture(g, env(), { keep: (s) => keepDrawnShape(s, zoom) });   // v7.5 item 4
      let sel = r.selection;
      if (r.changed) setHistory((h) => I.histPush(h, r.undo));
      // A plain click with a draw tool draws nothing, so it selects what is under it instead.
      if (g.type === "draw" && !r.changed) { const hits = I.hitAll({ ...env(), shapes: r.shapes, markers: r.markers }, pt); sel = hits.length ? [hits[0]] : []; }
      // Slides: one shape or marker per pick of the tool, then back to Select with it selected.
      if ((g.type === "draw" || g.placed) && !drawLock && (r.changed || sel.length)) setTool("select");
      showGesture({ shapes: r.shapes, markers: r.markers, selection: sel, guides: [], marquee: null });
      return;
    }
    drag.current = null;
    if (d?.mode === "pan") setPanning(false);
    if (d?.mode === "erase") {
      const b = eraseDraft; setEraseDraft(null);
      const moved = b && b.w * zoom > 4 && b.h * zoom > 4;
      if (!moved && d.hit >= 0) { patchFloor(activeFloor, (f) => ({ eraseBoxes: (f.eraseBoxes || []).filter((_, i) => i !== d.hit) })); return; }
      if (moved)
        patchFloor(activeFloor, (f) => ({ eraseBoxes: [...(f.eraseBoxes || []), { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h), src: "manual" }] }));
      return;
    }
  };
  const onPointerCancel = (e) => {
    pointers.current.delete(e.pointerId);
    abortGesture();
    if (drag.current?.mode === "pan") setPanning(false);
    drag.current = null; setEraseDraft(null);
  };

  // ---------- view: zoom and scroll ----------
  const zoomAbout = (nz) => {
    const el = wrapRef.current; if (!el) return;
    const v = I.zoomAt({ zoom, pan }, el.clientWidth / 2, el.clientHeight / 2, nz);
    setZoom(v.zoom); setPan(v.pan);
  };
  // v8.0 — Slides: the wheel scrolls the plan, Ctrl + wheel or a trackpad pinch zooms about the
  // pointer (interact.WHEEL_ZOOMS switches back to wheel = zoom). Bound natively, non-passive, so
  // Ctrl + wheel never reaches the browser's own page zoom.
  const onWheel = (e) => {
    if (!img || view !== "editor") return;
    e.preventDefault();
    const a = I.wheelAction(e), el = wrapRef.current;
    if (a.type === "pan") {
      // the plan can be scrolled to any edge but never right out of sight
      const keep = 80, w = img.w * zoom, h = img.h * zoom;
      setPan((p) => ({ x: Math.min(el.clientWidth - keep, Math.max(keep - w, p.x + a.dx)), y: Math.min(el.clientHeight - keep, Math.max(keep - h, p.y + a.dy)) }));
      return;
    }
    const r = el.getBoundingClientRect();
    const v = I.zoomAt({ zoom, pan }, e.clientX - r.left, e.clientY - r.top, zoom * a.factor);
    setZoom(v.zoom); setPan(v.pan);
  };
  useEffect(() => {
    const el = wrapRef.current; if (!el) return;
    const h = (e) => latest.current.onWheel(e);
    el.addEventListener("wheel", h, { passive: false });
    return () => el.removeEventListener("wheel", h);
  }, [view]);

  // ---------- editing commands (keyboard, toolbar and side panel all call these) ----------
  const ptsAttr = (pts) => pts.map((q) => `${q.x},${q.y}`).join(" ");
  const turnAttr = (s) => { const r = I.rotOf(s); if (!r) return undefined; const c = I.centerOf(s); return `rotate(${r} ${c.x} ${c.y})`; };
  const selShapeIds = () => new Set(I.idsOf(selection, "s")), selMarkerIds = () => new Set(I.idsOf(selection, "m"));
  const applySnapshot = (snap) => {
    setShapes(snap.shapes); setMarkers(snap.markers ?? []);
    if (snap.rooms) setRooms(snap.rooms);   // only room-mutating entries carry rooms (v7.1)
    setSelection([]);                       // the selection may be one of the items restored or removed
  };
  const undo = () => { const u = I.histUndo(history, { shapes, markers, rooms }); if (u) { setHistory(u.history); applySnapshot(u.restore); } };
  const redo = () => { const u = I.histRedo(history, { shapes, markers, rooms }); if (u) { setHistory(u.history); applySnapshot(u.restore); } };
  // a half-placed shape does not survive a change of tool, category, floor or view
  useEffect(() => { setPolyDraft(null); }, [tool, activeCat, activeFloor, areaMode, view]);
  // v8.0 — a many-sided shape is done: one undo step, selected, and back to Select unless the tool is locked on
  const finishPoly = (shape) => {
    setPolyDraft(null);
    if (!shape || !keepDrawnShape(shape, zoom)) return;
    setHistory((h) => I.histPush(h, { shapes, markers }));
    setShapes((a) => [...a, shape]);
    setSelection([I.sKey(shape.id)]);
    if (!drawLock) setTool("select");
  };
  // a chain of wall lines is done: each pair of points is its own ordinary line; one undo step for the run
  const finishChain = (shape, closed) => {
    setPolyDraft(null);
    const lines = shape ? I.chainToLines(shape, closed, nid).filter((s) => keepDrawnShape(s, zoom)) : [];
    if (!lines.length) return;
    setHistory((h) => I.histPush(h, { shapes, markers }));
    setShapes((a) => [...a, ...lines]);
    setSelection(lines.map((s) => I.sKey(s.id)));
    if (!drawLock) setTool("select");
  };
  const deleteSelection = () => {
    if (!selection.length) return;
    const ss = selShapeIds(), ms = selMarkerIds();
    pushUndo();
    if (ss.size) setShapes((a) => a.filter((s) => !ss.has(s.id)));
    if (ms.size) setMarkers((a) => a.filter((m) => !ms.has(m.id)));
    setSelection([]);
  };
  // Copies land on the floor on screen. A copy keeps its room when that room is on this floor;
  // otherwise it takes the active room, except a roof-void shape, which is never put in an ordinary
  // room by guesswork: it comes in unassigned and is flagged until a void room is picked.
  const insertCopies = (srcShapes, srcMarkers, offsetPx) => {
    const ss = srcShapes.filter((s) => catById(s.cat)), ms = srcMarkers.filter((m) => markerKindById(m.kind));
    if (!ss.length && !ms.length) return;
    const here = new Set(rooms.filter((r) => (r.floorId ?? activeFloor) === activeFloor).map((r) => r.id));
    const roomFor = (it) => here.has(it.room) ? it.room : it.cat === "roof_void_decon" ? (resolvedRoofVoidRoom?.id ?? null) : activeRoom;
    const c = I.cloneItems(ss, ms, nid, (it) => ({ floorId: activeFloor, room: roomFor(it) }));
    const d = offsetPx / zoom;
    const ns = c.shapes.map((s) => I.moveShape(s, d, d)), nm = c.markers.map((m) => ({ ...m, x: m.x + d, y: m.y + d }));
    pushUndo();
    setShapes((a) => [...a, ...ns]); setMarkers((a) => [...a, ...nm]);
    setSelection([...ns.map((s) => I.sKey(s.id)), ...nm.map((m) => I.mKey(m.id))]);
    setTool("select");
  };
  const selectedItems = () => { const ss = selShapeIds(), ms = selMarkerIds(); return [shapes.filter((s) => ss.has(s.id)), markers.filter((m) => ms.has(m.id))]; };
  const duplicateSelection = () => insertCopies(...selectedItems(), 14);
  const nudgeSelection = (dx, dy) => {
    const ss = selShapeIds(), ms = selMarkerIds();
    pushUndo();
    if (ss.size) setShapes((a) => a.map((s) => ss.has(s.id) ? I.moveShape(s, dx, dy) : s));
    if (ms.size) setMarkers((a) => a.map((m) => ms.has(m.id) ? { ...m, x: m.x + dx, y: m.y + dy } : m));
  };
  const modalOpen = requestOpen || instructionsOpen || !!exportModal || importOpen;
  const onKeyDown = (e) => {
    if (view !== "editor" || modalOpen || isTyping(e)) return;
    const ctrl = e.ctrlKey || e.metaKey, k = String(e.key || "").toLowerCase();
    if (e.code === "Space") {   // hold to pan; a focused button must not be "clicked" by it
      spaceDown.current = true; setSpaceHeld(true); e.preventDefault();
      if (e.target?.tagName === "BUTTON") e.target.blur();
      return;
    }
    if (polyDraft) {   // v8.0 — while placing points: Esc drops the shape, Enter closes it, Backspace / Ctrl+Z takes the last point back
      // a chain keeps the walls already placed on Esc or Enter; a half-drawn area is dropped on Esc
      if (polyDraft.chain && (e.key === "Escape" || e.key === "Enter")) { e.preventDefault(); finishChain(I.polyFinish(polyDraft), false); return; }
      if (e.key === "Escape") { setPolyDraft(null); return; }
      if (e.key === "Enter") { e.preventDefault(); const sh = I.polyFinish(polyDraft); if (sh) finishPoly(sh); return; }
      if (e.key === "Backspace" || e.key === "Delete" || (ctrl && k === "z")) { e.preventDefault(); setPolyDraft(I.polyBack(polyDraft)); return; }
      return;
    }
    if (e.key === "Escape") {
      if (!abortGesture()) { setSelection([]); setMeasure(null); setTool("select"); setDrawLock(false); }
      return;
    }
    if (gesture.current) return;   // nothing edits mid-drag
    if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); deleteSelection(); return; }
    if (ctrl && k === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
    if (ctrl && k === "y") { e.preventDefault(); redo(); return; }
    if (ctrl && k === "a") { e.preventDefault(); setTool("select"); setSelection([...shapes.filter(liveShape).map((s) => I.sKey(s.id)), ...markers.filter(liveMarker).map((m) => I.mKey(m.id))]); return; }
    if (ctrl && k === "d") { e.preventDefault(); duplicateSelection(); return; }
    // arrow keys nudge the selection by 1 SCREEN px (Shift = 10)
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key) && selection.length) {
      e.preventDefault();
      const step = (e.shiftKey ? 10 : 1) / zoom;
      nudgeSelection(e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0, e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0);
      return;
    }
    // v7.8 item 1 (Jordan 27 Nov 2026) — S = Select / edit (selection kept), P = Pan
    const kt = toolForKey(e);
    if (kt) { e.preventDefault(); setTool(kt); }
  };
  const onKeyUp = (e) => { if (e.code === "Space") { spaceDown.current = false; setSpaceHeld(false); } };
  // Ctrl+C / Ctrl+X. The shapes go onto the system clipboard as text, replacing whatever was there.
  const onCopy = (e, cut = false) => {
    if (view !== "editor" || modalOpen || isTyping(e) || !selection.length) return;
    if (String(window.getSelection?.() || "")) return;   // text highlighted on the page: leave the browser's own copy alone
    e.clipboardData?.setData("text/plain", I.clipText(...selectedItems()));
    e.preventDefault();
    pasteN.current = 0;
    if (cut) deleteSelection();
  };
  useEffect(() => {
    const kd = (e) => latest.current.onKeyDown(e), ku = (e) => latest.current.onKeyUp(e);
    const cp = (e) => latest.current.onCopy(e), ct = (e) => latest.current.onCopy(e, true);
    const off = () => latest.current.onKeyUp({ code: "Space" });   // Alt-Tab away with Space down
    window.addEventListener("keydown", kd); window.addEventListener("keyup", ku);
    window.addEventListener("copy", cp); window.addEventListener("cut", ct); window.addEventListener("blur", off);
    return () => {
      window.removeEventListener("keydown", kd); window.removeEventListener("keyup", ku);
      window.removeEventListener("copy", cp); window.removeEventListener("cut", ct); window.removeEventListener("blur", off);
    };
  }, []);
  const isTyping = (e) => isTypingTarget(e.target);

  // v7.3 — marker size in IMAGE px from the floor's scale (fixed real-world footprint), with a
  // screen-px floor so a far-zoomed-out marker is still visible and clickable.
  const markerSizePx = (m) => {
    const sc = scaleOf(m);
    const planPx = sc ? markerSizeM / sc : MARKER_FALLBACK_PX;
    return Math.max(planPx, MARKER_MIN_SCREEN_PX / zoom);
  };

  // ---------- calibration ----------
  const calPx = calLine ? Math.hypot(calLine.x2 - calLine.x1, calLine.y2 - calLine.y1) : 0;
  const applyScale = () => {
    const v = parseFloat(calInput);
    if (!v || !calPx) return;
    setScale((calUnit === "mm" ? v / 1000 : v) / calPx);
    setTool("select");
  };


  // Per-category display lines for the quantities panel — floor/ceiling strip each
  // produce two labelled outputs from the same underlying figure (strip + matching decon).
  const categoryLines = (c, row) => {
    if (c.id === "containment") {
      const v = row.counts.containment;
      return v ? [{ label: "Containment set-up", text: `${v} ×` }] : [];
    }
    if (c.id === "wall_strip") {
      const lines = [];
      if (row.wallLinm) lines.push({ label: "Wall strip", text: `${fmt(row.wallLinm)} lm → ${fmt(row.counts.wall_strip)} m²` });
      if (row.corniceLinm) lines.push({ label: "Cornice removal", text: `${fmt(row.corniceLinm)} lm` });
      if (row.skirtingLinm) lines.push({ label: "Skirting removal", text: `${fmt(row.skirtingLinm)} lm` });
      if (row.wallInsulM2 > 0) lines.push({ label: "Wall insulation removal", text: `${fmt(row.wallInsulM2)} m²` });   // v7.5 item 3
      return lines;
    }
    // v4.0 — Condition 2 is NETTED; the headline IS the priced figure. Shown even when
    // net <= 0 (never silently hidden — D1.6) with a sub-line showing the working.
    if (c.id === "condition2") {
      if (!row.c2 || !row.c2.shapes.length) return [];
      const isBad = row.c2.net_m2 <= 0 && !row.fullStrip;   // v7.5 item 6 — a full-strip 0 is expected
      const stripTotal = round2(row.c2.deductions.wall_strip + row.c2.deductions.ceiling_strip + row.c2.deductions.floor_strip);
      return [
        { label: row.fullStrip ? "Condition 2 clean (NET — full strip)" : "Condition 2 clean (NET)", text: `${fmt(row.c2.net_m2)} m²`, danger: isBad },
        { label: "  surface − strip", text: `${fmt(row.c2.surface_m2)} − ${fmt(stripTotal)}`, sub: true },
      ];
    }
    // v4.0 — cabinetry prices on FACE area; unset height is a hard-error state, shown loudly
    // rather than as a silent 0.
    if (c.id === "cabinetry") {
      if (!row.counts.cabinetry && !row.cabMissingH) return [];
      return [{ label: "Cabinetry face", text: row.cabMissingH ? "set height ⚠" : `${fmt(row.counts.cabinetry)} m²`, danger: row.cabMissingH }];
    }
    const v = row.counts[c.id];
    if (!v) return [];
    if (c.id === "floor_strip") return [
      { label: "Floor lining strip", text: `${fmt(v)} m²` },
      { label: "Subfloor decontamination", text: `${fmt(v)} m²` },
    ];
    if (c.id === "ceiling_strip") return [
      { label: "Ceiling lining strip", text: `${fmt(v)} m²` },
      { label: "Ceiling cavity decontamination", text: `${fmt(v)} m²` },
    ];
    if (c.id === "contingent") return [{ label: "Contingent (provisional)", text: `${fmt(v)} m²` }];
    // v7.9 item 15a — a void room in "Visibly affected only" shows the PRICED (typed) area, drawn below
    if (c.id === "roof_void_decon" && row.voidWork && row.voidWork.decon_mode === "visibly_affected") return [
      row.voidAffectedUnset
        ? { label: "Void decon — visibly affected", text: "set affected m² ⚠", danger: true }
        : { label: "Void decon — visibly affected", text: `${fmt(row.voidWork.decon_m2)} m²` },
      { label: "  drawn void", text: `${fmt(row.voidWork.decon_drawn_m2)} m²`, sub: true },
    ];
    return [{ label: c.label, text: `${fmt(v)} m²` }];
  };

  // ---------- visibility toggles (cosmetic only) ----------
  const toggleHiddenCat = (id) => setHiddenCats((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const toggleHiddenRoom = (id) => setHiddenRooms((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const showAll = () => { setHiddenCats(new Set()); setHiddenRooms(new Set()); };

  // ---------- collapsible sections ----------
  const toggleSection = (id) => setCollapsed((c) => ({ ...c, [id]: !c[id] }));
  const sectionHead = (id, title) => (
    <div style={{ ...st.h, cursor: "pointer", userSelect: "none" }} onClick={() => toggleSection(id)}>
      {collapsed[id] ? "▸" : "▾"} {title}
    </div>
  );

  // ---------- property scope field helpers ----------
  const setProp = (k, v) => setProperty((p) => ({ ...p, [k]: v }));
  const propNumField = (label, k) => (
    <label key={k} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11.5, gap: 4 }}>
      {label}
      <NumField value={property[k]} onCommit={(v) => setProp(k, v)}
        style={{ ...st.chInput, width: 46, fontSize: 11.5 }} />
    </label>
  );
  const propCheckField = (label, k) => (
    <label key={k} style={{ display: "flex", gap: 5, alignItems: "center", fontSize: 11.5 }}>
      <input type="checkbox" checked={!!property[k]} onChange={(e) => setProp(k, e.target.checked)} /> {label}
    </label>
  );
  const qline = (label, text, color) => (
    <div key={label} style={st.qLine}>
      {color ? <span style={{ ...st.swatch, background: color }} /> : <span style={{ width: 12 }} />}
      <span style={{ flex: 1 }}>{label}</span>
      <span style={st.num}>{text}</span>
    </div>
  );



  const downloadFile = (filename, text, type = "application/json") => {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // ---------- v6.0 item 1: scope image (PNG) ----------
  // The markup already carries the whole scope visually; today that picture only exists on
  // screen. This renders it as a figure for a quote or an ops handoff. ONE IMAGE PER FLOOR —
  // shape coordinates live in their own floor's plan pixel space, so floors cannot be combined.
  // Rendered at the STORED PLAN RESOLUTION, not the zoomed viewport, or text is unreadable on
  // a 4000 px plan. Not client-branded: it is a figure, not a standalone deliverable.
  const hexToRgba = (hex, a) => {
    const h = hex.replace("#", "");
    const n = parseInt(h.length === 3 ? h.split("").map((x) => x + x).join("") : h, 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
  };
  // v7.8 — the legend builders live in quantities.js (scopeLegendEntries / markerLegendEntries) so
  // the no-dimensions export (item 4) is testable headlessly.
  // v7.0 item 2 — one image PER OVERLAY plus the combined. Where transparent fills overlap on
  // the combined image the colours blend, shapes disappear and the legend stops matching what
  // is visible; a single-layer image has no blending and its legend is exact by construction.
  // overlay: "ALL" | a category id | "equipment" (markers get their own layer).
  const loadImageEl = (src) => new Promise((res, rej) => {
    const el = new Image();
    el.onload = () => res(el); el.onerror = rej; el.src = src;
  });
  // v7.12 — fid and plan default to the floor on screen; the Claude export passes another floor's.
  const renderScopeBlob = async (overlay, { noDims: nd = false, fid = activeFloor, plan = img } = {}) => {
    const fRec = floors.find((f) => f.id === fid) || null;
    const allShapes = shapes.filter((s) => (s.floorId ?? fid) === fid);
    const allMarkers = markers.filter((m) => (m.floorId ?? fid) === fid);
    const isFinding = (m) => !!markerKindById(m.kind)?.finding;
    const markerOnly = overlay === "equipment" || overlay === "findings";
    const fShapes = overlay === "ALL" ? allShapes : markerOnly ? [] : allShapes.filter((s) => s.cat === overlay);
    // v7.8 item 3 — findings draw on the combined image and on their own "findings" layer; the
    // equipment layer stays equipment only.
    const fMarkers = overlay === "ALL" ? allMarkers : overlay === "equipment" ? allMarkers.filter((m) => !isFinding(m))
      : overlay === "findings" ? allMarkers.filter(isFinding) : [];
    // legend: exactly what THIS image shows — a single-layer image never lists another layer
    let entries = markerOnly ? [] : Q.scopeLegendEntries(fid, fShapes, { noDims: nd });
    const markerEntries = fMarkers.length
      ? [...Q.markerLegendEntries(fMarkers, MARKER_KINDS, { noDims: nd }), ...Q.markerLegendEntries(fMarkers, FINDING_KINDS, { noDims: nd })]
          .map((e) => ({ ...e, icon: markerKindById(e.kindId)?.icon }))
      : [];
    {
      const im = await loadImageEl(plan.src);
      const iconEls = {};
      for (const k of ALL_MARKER_KINDS) if (fMarkers.some((m) => m.kind === k.id)) iconEls[k.id] = await loadImageEl(k.icon);
      const W0 = plan.w, H0 = plan.h;
      const fs = Math.max(13, Math.round(W0 / 85));          // scale type to the plan, not the screen
      const PAD = Math.round(fs * 1.2);
      const headerH = Math.round(fs * 3.4);
      const rowH = Math.round(fs * 1.75);
      const legendCount = entries.length + markerEntries.length;
      const cols = legendCount > 7 ? 2 : 1;
      const legendH = legendCount ? Math.round(fs * 1.6) + Math.ceil(legendCount / cols) * rowH : 0;
      const footerH = Math.round(fs * 2.2);
      const W = W0 + PAD * 2, H = headerH + H0 + legendH + footerH;
      const cv = document.createElement("canvas");
      cv.width = W; cv.height = H;
      const g = cv.getContext("2d");
      g.fillStyle = "#ffffff"; g.fillRect(0, 0, W, H);
      // header
      g.fillStyle = "#111"; g.textBaseline = "top";
      g.font = `600 ${Math.round(fs * 1.15)}px system-ui, sans-serif`;
      g.fillText(jobName || "UNNAMED JOB", PAD, Math.round(fs * 0.6));
      g.font = `${fs}px system-ui, sans-serif`; g.fillStyle = "#444";
      const overlayLabel = overlay === "ALL" ? "all layers" : overlay === "equipment" ? "Equipment" : overlay === "findings" ? "Assessment findings" : (catById(overlay)?.label || overlay);
      g.fillText(`Scope markup${fRec?.name?.trim() ? ` — floor ${fRec.name.trim()}` : ""} — ${overlayLabel}`, PAD, Math.round(fs * 2.0));
      // plan + shapes
      g.drawImage(im, PAD, headerH, W0, H0);
      // v7.11 (PA-2026-12-14-04) — Tier 1: paint out the plan's own size and length labels, each in
      // the colour around it, so the image carries no dimension anywhere.
      if (nd && (fRec?.eraseBoxes || []).length) {
        const tc = document.createElement("canvas"); tc.width = W0; tc.height = H0;
        const tg = tc.getContext("2d", { willReadFrequently: true });
        tg.drawImage(im, 0, 0, W0, H0);
        const px = tg.getImageData(0, 0, W0, H0).data;
        for (const b of fRec.eraseBoxes) {
          const [r, gg, bb] = ringColour(px, W0, H0, b);
          g.fillStyle = `rgb(${r},${gg},${bb})`;
          g.fillRect(PAD + b.x, headerH + b.y, b.w, b.h);
        }
      }
      g.save();
      g.translate(PAD, headerH);
      for (const s of fShapes) {
        const c = catById(s.cat); if (!c) continue;
        if (s.type === "rect") {
          const turned = I.rotOf(s);   // v8.0 — a turned rect is drawn turned about its own centre
          if (turned) { const ctr = I.centerOf(s); g.save(); g.translate(ctr.x, ctr.y); g.rotate(turned * Math.PI / 180); g.translate(-ctr.x, -ctr.y); }
          g.fillStyle = hexToRgba(c.color, FILL_OPACITY);
          g.fillRect(s.x, s.y, s.w, s.h);
          g.strokeStyle = c.color; g.lineWidth = Math.max(1.5, fs / 9); g.setLineDash([]);
          g.strokeRect(s.x, s.y, s.w, s.h);
          if (turned) g.restore();
        } else if (s.type === "poly") {   // v8.0
          g.beginPath(); s.pts.forEach((q, i) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y))); g.closePath();
          g.fillStyle = hexToRgba(c.color, FILL_OPACITY); g.fill();
          g.strokeStyle = c.color; g.lineWidth = Math.max(1.5, fs / 9); g.setLineDash([]); g.lineJoin = "miter"; g.stroke();
        } else {
          g.strokeStyle = c.color; g.lineWidth = Math.max(3, fs / 4); g.lineCap = "round";
          // v7.8 item 6 — a tape seal draws dotted, so it reads apart from a zip wall
          g.setLineDash(s.skirtingOnly ? [fs / 2, fs / 3] : (s.cat === "containment" && CONTAIN_DASH[containMethodOf(s)]?.map((v) => v * fs / 12)) || []);
          g.beginPath(); g.moveTo(s.x1, s.y1); g.lineTo(s.x2, s.y2); g.stroke();
          g.setLineDash([]);
          if (wallInsulationOn(s)) {   // v7.5 item 3 — same dashed inner stroke as on screen
            g.strokeStyle = "#fff"; g.lineWidth = Math.max(1, fs / 11); g.setLineDash([fs / 2.5, fs / 3.5]);
            g.beginPath(); g.moveTo(s.x1, s.y1); g.lineTo(s.x2, s.y2); g.stroke();
            g.setLineDash([]);
          }
        }
      }
      // v7.0 item 8 — equipment markers, sized relative to the plan (not the on-screen constant)
      // v7.3 — same real-world footprint as on the canvas (no screen-px floor here: the export is
      // the plan at full resolution, so the plan-size marker is always legible)
      for (const m of fMarkers) {
        const el = iconEls[m.kind]; if (!el) continue;
        const sc = scaleOf(m);
        const ms = Math.round(sc ? markerSizeM / sc : MARKER_FALLBACK_PX);
        g.fillStyle = "rgba(255,255,255,0.72)";
        g.beginPath(); g.arc(m.x, m.y, ms / 2 + Math.max(2, fs / 8), 0, Math.PI * 2); g.fill();
        g.strokeStyle = "#333"; g.lineWidth = Math.max(1, fs / 14); g.stroke();
        g.drawImage(el, m.x - ms / 2, m.y - ms / 2, ms, ms);
      }
      g.restore();
      // legend — only what is actually on THIS plan, never the full catalogue
      let y = headerH + H0 + Math.round(fs * 0.5);
      g.fillStyle = "#111"; g.font = `600 ${fs}px system-ui, sans-serif`;
      g.fillText("KEY", PAD, y);
      y += Math.round(fs * 1.5);
      const colW = Math.floor((W - PAD * 2) / cols);
      [...entries, ...markerEntries].forEach((e, i) => {
        const cx = PAD + (i % cols) * colW;
        const cy = y + Math.floor(i / cols) * rowH;
        const sw = Math.round(fs * 1.1);
        if (e.kindId && iconEls[e.kindId]) {
          g.drawImage(iconEls[e.kindId], cx, cy, sw, sw);
        } else {
          g.fillStyle = hexToRgba(e.color, e.kind === "line" ? 1 : FILL_OPACITY);
          g.fillRect(cx, cy + Math.round(fs * 0.2), sw, e.kind === "line" ? Math.round(fs * 0.35) : sw);
          g.strokeStyle = e.color; g.lineWidth = 1.5;
          g.strokeRect(cx, cy + Math.round(fs * 0.2), sw, e.kind === "line" ? Math.round(fs * 0.35) : sw);
          if (e.tapeSeal) {   // v7.8 item 6 — white gaps mark the tape-seal swatch
            const my = cy + Math.round(fs * 0.2) + Math.round(fs * 0.175);
            g.strokeStyle = "#fff"; g.lineWidth = Math.max(2, fs / 5); g.setLineDash([fs / 8, fs / 5]);
            g.beginPath(); g.moveTo(cx, my); g.lineTo(cx + sw, my); g.stroke(); g.setLineDash([]);
          }
          if (e.dash) {   // v8.1 — a wall with no zip: the swatch carries the plan's long dashes
            const my = cy + Math.round(fs * 0.2) + Math.round(fs * 0.175);
            g.strokeStyle = "#fff"; g.lineWidth = Math.max(2, fs / 5); g.setLineDash(e.dash === "diffuser_seal" ? [fs / 2, fs / 8, fs / 8, fs / 8] : [fs / 2, fs / 5]);
            g.beginPath(); g.moveTo(cx, my); g.lineTo(cx + sw, my); g.stroke(); g.setLineDash([]);
          }
          if (e.insulation) {   // v7.5 item 3 — dashed white inner stroke, as on the plan
            const my = cy + Math.round(fs * 0.2) + Math.round(fs * 0.175);
            g.strokeStyle = "#fff"; g.lineWidth = Math.max(1, fs / 11); g.setLineDash([fs / 4, fs / 6]);
            g.beginPath(); g.moveTo(cx, my); g.lineTo(cx + sw, my); g.stroke(); g.setLineDash([]);
          }
        }
        g.fillStyle = "#111"; g.font = `${Math.round(fs * 0.92)}px system-ui, sans-serif`;
        g.fillText(e.label, cx + sw + Math.round(fs * 0.6), cy + Math.round(fs * 0.15));
        g.font = `600 ${Math.round(fs * 0.92)}px system-ui, sans-serif`;
        const tw = g.measureText(e.text).width;
        g.fillText(e.text, cx + colW - tw - Math.round(fs * 0.8), cy + Math.round(fs * 0.15));
      });
      // footer
      g.fillStyle = "#666"; g.font = `${Math.round(fs * 0.8)}px system-ui, sans-serif`;
      g.fillText(`${new Date().toLocaleDateString("en-AU")} · bml-floorplan-markup ${APP_VERSION} · ${nd ? "scope only, no dimensions" : "quantities only, not a priced document"}`,
        PAD, H - footerH + Math.round(fs * 0.5));

      return await new Promise((res) => cv.toBlob(res, "image/png"));
    }
  };
  // v7.11 — find the plan's size and length labels by text recognition; replaces this floor's
  // earlier OCR boxes and keeps any drawn by hand.
  const runDimOcr = async () => {
    if (!img || ocrBusy) return;
    const fid = activeFloor;
    setOcrBusy(true); setOcrMsg("Loading the text reader (first use downloads about 10 MB)…");
    try {
      const { findDimBoxes } = await import("./ocrDims.js");
      const found = await findDimBoxes(img.src, { W: img.w, H: img.h, onProgress: setOcrMsg });
      patchFloor(fid, (f) => ({ eraseBoxes: [...(f.eraseBoxes || []).filter((b) => b.src !== "ocr"), ...found] }));
      setOcrMsg(`Found ${found.length} dimension label${found.length === 1 ? "" : "s"}. Check the red boxes on the plan: with the eraser box tool, click a box to remove it or drag to add one the reader missed.`);
    } catch (err) {
      setOcrMsg(`The text reader failed (${err?.message || err}). Draw the boxes by hand with the eraser box tool.`);
    } finally { setOcrBusy(false); }
  };
  const downloadBlob = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  const scopeFileBase = (fid = activeFloor) => {
    const jobNo = (jobName.match(/BMLJ\d+/i) || [])[0] || (jobName || "job").replace(/\s+/g, "_").slice(0, 40);
    const floorLbl = (floors.find((f) => f.id === fid)?.name?.trim() || "Floor").replace(/[^\w-]+/g, "_");
    return `${jobNo}_Scope_${floorLbl}`;
  };
  // The combined image alone (renamed *_ALL per the CO's convention).
  const exportScopeImage = async () => {
    if (!img) { alert("Load this floor's plan image first — the scope image is drawn on the plan."); return; }
    const fid = activeFloor;
    if (!shapes.some((s) => (s.floorId ?? fid) === fid) && !markers.some((m) => (m.floorId ?? fid) === fid)) { alert("Nothing is marked up on this floor yet."); return; }
    try {
      const blob = await renderScopeBlob("ALL", { noDims });
      if (!blob) throw new Error("no blob");
      downloadBlob(blob, `${scopeFileBase()}_ALL${noDims ? "_nodims" : ""}.png`);
    } catch { alert("Could not render the scope image."); }
  };
  // v7.12 — the overlay list, shared by the button and the Claude export so the two sets cannot differ.
  const scopeOverlays = (fid) => {
    const fShapes = shapes.filter((s) => (s.floorId ?? fid) === fid);
    const fMarkers = markers.filter((m) => (m.floorId ?? fid) === fid);
    return [
      ...LEFT_BAR_CATS.filter((c) => fShapes.some((s) => s.cat === c.id)).map((c) => ({ id: c.id, suffix: c.id })),
      ...(fMarkers.some((m) => !markerKindById(m.kind)?.finding) ? [{ id: "equipment", suffix: "equipment" }] : []),
      ...(fMarkers.some((m) => markerKindById(m.kind)?.finding) ? [{ id: "findings", suffix: "findings" }] : []),   // v7.8 item 3
      { id: "ALL", suffix: "ALL" },
    ];
  };
  const renderFloorForClaude = async (fid, { noDims: nd }) => {
    const f = floors.find((x) => x.id === fid);
    let plan = fid === activeFloor ? img : null;
    if (!plan && f?.imgW) {
      const blob = await getImageBlob(imageKeyFor(jobId, fid, FIRST_FLOOR_ID));
      if (blob) plan = { src: await blobToDataURL(blob), w: f.imgW, h: f.imgH };
    }
    if (!plan) throw new Error(`floor "${f?.name || fid}" has no plan image loaded`);
    const out = [];
    for (const ov of scopeOverlays(fid)) {
      const blob = await renderScopeBlob(ov.id, { noDims: nd, fid, plan });
      if (!blob) throw new Error(`could not render ${ov.suffix} on floor "${f?.name || fid}"`);
      out.push({ name: `${scopeFileBase(fid)}_${ov.suffix}${nd ? "_nodims" : ""}.png`, overlay: ov.suffix, blob });
    }
    return out;
  };
  // v7.0 item 2 — one image per overlay actually used on this floor, PLUS the combined.
  // Sequential with a small gap: browsers throttle a burst of programmatic downloads.
  const exportScopeImagesPerOverlay = async () => {
    if (!img) { alert("Load this floor's plan image first — the scope images are drawn on the plan."); return; }
    const fid = activeFloor;
    const fShapes = shapes.filter((s) => (s.floorId ?? fid) === fid);
    const fMarkers = markers.filter((m) => (m.floorId ?? fid) === fid);
    if (!fShapes.length && !fMarkers.length) { alert("Nothing is marked up on this floor yet."); return; }
    const overlays = scopeOverlays(fid);
    try {
      for (const ov of overlays) {
        const blob = await renderScopeBlob(ov.id, { noDims });
        if (!blob) throw new Error("no blob");
        downloadBlob(blob, `${scopeFileBase()}_${ov.suffix}${noDims ? "_nodims" : ""}.png`);
        await new Promise((r) => setTimeout(r, 350));
      }
    } catch { alert("Could not render one of the scope images."); }
  };

  const quantitiesText = () => JSON.stringify(buildExport(), null, 2);
  const exportQuantities = () => {
    const filename = `${(jobName || "job").replace(/\s+/g, "_")}_markup_quantities.json`;
    const text = quantitiesText();
    downloadFile(filename, text);
    setCopyMsg("");
    setExportModal({
      title: "Quantities JSON",
      hint: `Downloaded ${filename} to your browser's downloads folder — move it into the job folder. Or copy below to paste straight into the Cowork report chat.`,
      text, filename,
    });
  };

  const projectText = () => {
    const data = {
      // v7 adds markers[] (equipment), floorCov on floor-strip shapes, zone on containment
      // lines, elecFittings/plumbFixtures on rooms, and the reshaped property block.
      // Import accepts any version (it keys off `format`), so v2-v6 files still load.
      format: "bml-markup-project", version: 7, image_embedded: false,
      savedAt: new Date().toISOString(),
      imgW: img?.w || 0, imgH: img?.h || 0,
      // v5.0: floors[] plus floorId-tagged rooms/shapes. calLine/scale are still written as a
      // first-floor mirror so the live v4.2 app can still read a file saved from here.
      jobName, rooms, shapes, markers, property, floors, activeFloor,
      calLine: floors[0]?.calLine ?? null, scale: floors[0]?.scale ?? null,
    };
    return JSON.stringify(data);
  };
  const exportProject = () => {
    const filename = `${(jobName || "job").replace(/\s+/g, "_")}_markup_PROJECT.json`;
    const text = projectText();
    downloadFile(filename, text);
    setCopyMsg("");
    setExportModal({
      title: "Project file JSON (markup backup)",
      hint: `Downloaded ${filename} — move it into the Drive job folder. On import you re-load the plan image from the job folder; markup auto-rescales to it.`,
      text, filename,
    });
  };

  const doCopy = async () => {
    const text = exportModal?.text || "";
    try {
      await navigator.clipboard.writeText(text);
      setCopyMsg("Copied ✓");
    } catch {
      try {
        taRef.current.focus(); taRef.current.select();
        const ok = document.execCommand("copy");
        setCopyMsg(ok ? "Copied ✓" : "Text selected — press Ctrl+C now");
      } catch { setCopyMsg("Select the text and press Ctrl+C"); }
    }
    setTimeout(() => setCopyMsg(""), 3000);
  };

  // ---------- import project (paste text or file) ----------
  const importProject = (raw) => {
    try {
      const d = JSON.parse(raw);
      if (d.format !== "bml-markup-project") throw new Error("bad format");
      const id = view === "editor" && jobId ? jobId : String(Date.now());
      loadedRef.current = false;
      // v7.5 — the PROJECT-file migration is shared with the headless re-export (quantities.js).
      const mig = migrateProjectFile(d);
      const { shapes, convertedFullStrip, activeFloor: af } = mig;
      // importing INTO the open job is the user's own overwrite: keep this editor's savedAt so it saves
      if (id !== jobId) { storedAtRef.current = null; conflictWarned.current = false; }
      setJobId(id); setJobName(mig.jobName); setRooms(mig.rooms);
      setActiveRoom(mig.rooms.find((r) => r.floorId === af)?.id ?? null);
      setShapes(mig.shapes); setFloors(mig.floors); setActiveFloor(af);
      setMarkers(mig.markers);
      setSelection([]); setHistory(I.emptyHistory);
      setProperty(mig.property);
      setHiddenCats(new Set()); setHiddenRooms(new Set());
      idRef.current = Math.max(1, ...shapes.map((s) => s.id + 1), ...(d.rooms || []).map((x) => x.id + 1), ...(d.markers || []).map((m) => m.id + 1));
      if (d.img?.src) {
        // legacy v2.1 project files with embedded image (always single-floor)
        setImg(d.img);
        pendingRescale.current = null;
        requestAnimationFrame(() => fitView(d.img.w, d.img.h));
        if (storageOk) {
          (async () => {
            try {
              const blob = dataURLToBlob(d.img.src);
              await putImageBlob(imageKeyFor(id, af, FIRST_FLOOR_ID), blob);
            } catch {}
          })();
        }
      } else {
        setImg(null);
        // Each floor is re-paired with its OWN plan and auto-rescaled against the size it was
        // marked up at, so the pending sizes are keyed by floor rather than one job-wide pair.
        const pend = {};
        for (const f of mig.floors) if (f.imgW) pend[f.id] = { w: f.imgW, h: f.imgH };
        pendingRescale.current = Object.keys(pend).length ? pend : null;
      }
      loadedRef.current = true;
      setImportOpen(false); setImportText("");
      setView("editor");
      setSaveState("dirty"); // autosave writes it back into IndexedDB
      const msgs = [];
      if (convertedFullStrip) msgs.push("Legacy full-strip shapes were converted to floor strip — overlay ceiling strip separately.");
      if (!d.img?.src) msgs.push("Markup restored. Now load the floor plan image (paste/drop/upload) — the same plan from the job folder. Markup will auto-align.");
      if (msgs.length) alert(msgs.join("\n\n"));
    } catch { alert("Not a valid BML markup project file / JSON."); }
  };

  // v7.5 item 8 — Open PROJECT.json → Export quantities, in one step. The file is migrated and
  // recomputed headlessly (quantities.js); the editor, the open job and IndexedDB are NOT touched,
  // so this is safe from the home screen or mid-job. A file that cannot be quantified (no
  // calibration / no plan) is refused with the reason — no partial file is ever written.
  const reexportFromFile = (file) => {
    if (!file) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        const { exp, state } = reexportFromProject(r.result);
        const filename = `${(state.jobName || "job").replace(/\s+/g, "_")}_markup_quantities.json`;
        const text = JSON.stringify(exp, null, 2);
        downloadFile(filename, text);
        setCopyMsg("");
        const errs = exp.flags.filter((f) => f.severity === "ERROR").length;
        setExportModal({
          title: "Quantities JSON — re-exported from PROJECT file",
          hint: `Recomputed from ${file.name} (saved ${exp.project_saved_at ? new Date(exp.project_saved_at).toLocaleString("en-AU") : "— no timestamp in file"}) and downloaded as ${filename}. Marked reexported_from_project: true. ${exp.flags.length} flag(s)${errs ? `, ${errs} ERROR` : ""} — see flags[]. Nothing was loaded into the editor.`,
          text, filename,
        });
        if (state.convertedFullStrip) alert("This PROJECT file predates v3.1: its full-strip shapes were read as floor strip (overlay ceiling separately). They carry no floor covering, so the export hard-errors FLOOR_COVERING_NOT_SET until the file is re-marked.");
      } catch (err) {
        alert(err instanceof ReexportError ? err.message : `Could not re-export this file: ${err?.message || err}`);
      }
    };
    r.readAsText(file);
  };
  const reexportPicker = (label, style) => (
    <label style={{ ...btn(false), textAlign: "center", cursor: "pointer", ...style }}
      title="Pick a *_markup_PROJECT.json: every quantity is recomputed and a quantities JSON downloads. The open job is not touched.">
      {label}
      <input type="file" accept=".json,application/json" data-testid="reexport-input" style={{ display: "none" }}
        onChange={(e) => { reexportFromFile(e.target.files[0]); e.target.value = ""; }} />
    </label>
  );

  const importFromFile = (file) => {
    if (!file) return;
    const r = new FileReader();
    r.onload = () => importProject(r.result);
    r.readAsText(file);
  };

  // ---------- rooms ----------
  const [newRoom, setNewRoom] = useState("");
  // v7.8 item 10(b) — Enter passes the input's own value, so the last keystroke (e.g. a closing
  // bracket typed just before Enter) can never be lost to a render that has not landed yet.
  const addRoom = (typed) => {
    const n = (typeof typed === "string" ? typed : newRoom).trim(); if (!n) return;
    const r = { id: nid(), name: n, ch: "2.4", plumbIso: false, elecIso: false, floorId: activeFloor, void_type: null };
    setRooms((a) => [...a, r]); setActiveRoom(r.id); setNewRoom("");
  };
  // v5.0 void room — created MANUALLY on the active floor with an EXPLICITLY chosen type and a
  // typed name. Nothing here is inferred: the engine keys off void_type, never off the name.
  // v6.0 — only ROOF voids are rooms now. The name is typed (pre-filled, editable); the type is
  // no longer a choice because there is only one, so nothing is being guessed.
  const roofVoidRoomsHere = rooms.filter((r) => r.floorId === activeFloor && r.void_type === "roof_void");
  // v7.8 item 5 — the same explicit route makes a SUBFLOOR void room (void_type "subfloor").
  const addVoidRoom = (presetName, voidType = "roof_void") => {
    const n = (presetName ?? newRoom).trim();
    if (!n) { alert(`Type a name for the ${voidType === "subfloor" ? "subfloor void" : "roof void"} room first.`); return; }
    const r = { id: nid(), name: n, ch: "2.4", plumbIso: false, elecIso: false, boardIso: false, floorId: activeFloor, void_type: voidType };
    setRooms((a) => [...a, r]); setActiveRoom(r.id); if (presetName == null) setNewRoom("");
    return r;
  };
  // v6.0 item 2 — delete a room. A room carrying shapes is NEVER deleted silently: the confirm
  // states exactly how many shapes and how much area go with it, because losing quantities
  // without a warning is how a quote ends up under-scoped. Undo-able (pushUndo) and totals
  // recompute immediately, since a stale total is worse than no total.
  const deleteRoom = (id) => {
    const r = rooms.find((x) => x.id === id); if (!r) return;
    const rs = shapes.filter((s) => s.room === id);
    const rMk = markers.filter((m) => m.room === id);   // equipment markers go with the room
    let msg = `Delete room "${r.name || "(unnamed)"}"?`;
    if (rs.length || rMk.length) {
      const area = rs.reduce((a, s) => a + (isArea(s) ? (qtyOf(s) || 0) : 0), 0);
      const lines = rs.filter((s) => s.type === "line").length;
      const parts = [];
      if (rs.length) parts.push(`${rs.length} shape${rs.length === 1 ? "" : "s"}`);
      if (area > 0) parts.push(`${fmt(round2(area))} m²`);
      if (lines) parts.push(`${lines} line${lines === 1 ? "" : "s"}`);
      if (rMk.length) parts.push(`${rMk.length} equipment marker${rMk.length === 1 ? "" : "s"}`);
      msg = `Delete room "${r.name || "(unnamed)"}" AND ITS MARKUP?\n\nThis destroys ${parts.join(" · ")}.\nThose quantities will disappear from the quote.\n\nCtrl+Z will undo it.`;
    }
    if (!window.confirm(msg)) return;
    pushUndo(true);   // this op mutates rooms — the only entry type that restores them
    setShapes((a) => a.filter((s) => s.room !== id));
    setMarkers((a) => a.filter((m) => m.room !== id));
    setRooms((a) => a.filter((x) => x.id !== id));
    if (activeRoom === id) setActiveRoom(rooms.find((x) => x.id !== id && x.floorId === activeFloor)?.id ?? null);
    const gone = new Set([...rs.map((s) => I.sKey(s.id)), ...rMk.map((m) => I.mKey(m.id))]);
    setSelection((sel) => sel.filter((k) => !gone.has(k)));
    if (roofVoidTarget === id) setRoofVoidTarget(null);
  };

  // A roof-void shape must never be left unassigned — an unassigned one produces quantities with
  // no room, which lands in the quote as an orphan line. Binding is by void_type, NEVER by the
  // room's name: matching on a name is the inference class that v5.0 exists to forbid and flags.
  const [roofVoidTarget, setRoofVoidTarget] = useState(null);
  const resolvedRoofVoidRoom = roofVoidRoomsHere.find((r) => r.id === roofVoidTarget) || (roofVoidRoomsHere.length === 1 ? roofVoidRoomsHere[0] : null);
  const ensureRoofVoidRoom = () => {
    if (resolvedRoofVoidRoom) return resolvedRoofVoidRoom;
    if (roofVoidRoomsHere.length > 1) { alert("This floor has more than one roof void room — pick which one these shapes belong to first."); return null; }
    if (!window.confirm('This floor has no roof void room, and a roof-void shape cannot be left unassigned.\n\nCreate a room "Roof Void" on this floor now? (You can rename it afterwards.)')) return null;
    const r = addVoidRoom("Roof Void");
    if (r) setRoofVoidTarget(r.id);
    return r;
  };

  const sel = shapes.find((s) => s.id === selId);
  const selMarker = markers.find((m) => m.id === selMarkerId);
  const measLen = measure ? Math.hypot(measure.x2 - measure.x1, measure.y2 - measure.y1) : 0;
  const labelFs = Math.max(11 / zoom, 2);
  const saveLabel = { idle: "", dirty: "Unsaved…", saving: "Saving…", saved: "Saved ✓", error: "SAVE FAILED — export project JSON now",
    conflict: "NOT SAVED — job changed elsewhere; reopen it" }[saveState];
  const versionStamp = `${APP_VERSION}${BUILD_DATE ? ` · ${BUILD_DATE}` : ""}`;

  // ---------- modals (shared between views) ----------
  // v7.0 items 6+7 — ALL instruction text in one place, shown in the first-open modal AND the
  // collapsible Instructions section. Nothing was deleted from the old always-visible copy; the
  // C2 netting line is REWORDED per the CO with one correction: the CO's draft said "the pricing
  // engine subtracts stripped surfaces" — since v4.0 the APP nets at export and the engine
  // asserts the netted figure. The instruction to Jordan (draw the full zone) is identical
  // under both mechanisms; the attribution is now the true one. Deviation logged for the PRC.
  const instructionsBody = (
    <>
      <div style={st.meta}><strong style={{ color: "#1b1e24" }}>Condition 2 (blue):</strong> C2 zone total = gross floor + ceiling + walls of the drawn zone. Do NOT try to exclude strip-out areas from the zone — stripped surfaces are subtracted automatically (the app nets them out of the exported C2 figure; the pricing engine asserts that netted figure, prices strip areas at strip rates and only the REMAINDER at decon rates). Drawing around strip areas double-nets and under-prices the decon. Part-room zones are fine.</div>
      <div style={st.meta}><strong style={{ color: "#1b1e24" }}>Spot cuts:</strong> draw the ACTUAL cutout area (incl. your strip-past-contamination allowance) — quantities price what you draw.</div>
      <div style={st.meta}><strong style={{ color: "#1b1e24" }}>Editing:</strong> works like Google Slides. Click to select, Shift-click or drag a box for several, drag to move, drag a handle to resize, drag the round handle to turn a shape. To draw a many-sided area, pick the point-by-point button on the canvas toolbar, click each corner, and click the first point again to close it (Enter also closes, Backspace takes a point back). Wall strip and containment lines work the same way in that mode: each click after the first lays one line from the previous point, and Enter, Esc or a double-click ends the run. Click the same spot again to reach a shape underneath. Edges snap to nearby shapes (hold Alt to stop that). Shift = straight lines and moves · Ctrl-drag or Ctrl+D = copy · Ctrl+C / X / V · Del · Ctrl+Z / Ctrl+Y · arrows nudge. Double-click a scope category to keep drawing until Esc. The wheel scrolls the plan, Ctrl + wheel or a pinch zooms, space-drag pans.</div>
      <div style={st.meta}><strong style={{ color: "#1b1e24" }}>Floor strip:</strong> every floor-strip shape needs its floor covering selected — the strip rate depends on it and the export hard-errors without it.</div>
      <div style={st.meta}><strong style={{ color: "#1b1e24" }}>Equipment:</strong> place icon markers on the plan (section 3), tagged to the active room — counts export per room. Drymatic markers also need heat mats m². Days are entered once, in Property scope.</div>
      <div style={st.meta}><strong style={{ color: "#1b1e24" }}>Floors:</strong> each floor has its OWN plan image and calibration. Labels are yours — the app never names a floor. Roof-void shapes bind to a roof void room; a ceiling void between storeys is scoped with strip-ceiling + its insulation option.</div>
      <div style={st.meta}><strong style={{ color: "#1b1e24" }}>Never priced here:</strong> this tool exports quantities only — rates and pricing live in the engine.</div>
    </>
  );

  // v7.8 item 2 — "Request a change": one text box; Send downloads markup_request_YYYY-MM-DD_HHMM.md
  // (line 1 the Generated stamp, then a heading, the text verbatim, then the context).
  const sendRequest = () => {
    if (!requestText.trim()) return;
    const selShape = shapes.find((s) => s.id === selId);
    const selMk = markers.find((m) => m.id === selMarkerId);
    const selection = selShape ? `shape id ${selShape.id} (${catById(selShape.cat)?.label || selShape.cat})`
      : selMk ? `marker id ${selMk.id} (${markerKindById(selMk.kind)?.label || selMk.kind})` : selection.length > 1 ? `${selection.length} items` : "";
    const { filename, content } = buildChangeRequest({
      text: requestText, appVersion: APP_VERSION, buildDate: BUILD_DATE, jobName,
      floor: activeFloorRec?.name || "", room: rooms.find((r) => r.id === activeRoom)?.name || "", selection,
    });
    downloadFile(filename, content, "text/markdown");
    setRequestOpen(false); setRequestText("");
  };

  const modals = (
    <>
      <style>{GLOBAL_CSS}</style>
      {requestOpen && (
        <div style={st.overlay} onClick={() => setRequestOpen(false)}>
          <div style={{ ...st.modal, maxWidth: 520 }} onClick={(e) => e.stopPropagation()} data-testid="request-dialog">
            <div style={{ ...st.h, fontSize: 13 }}>Request a change to the markup app</div>
            <textarea autoFocus value={requestText} onChange={(e) => setRequestText(e.target.value)} style={{ ...st.ta, height: 140, fontSize: 13, fontFamily: "inherit" }}
              placeholder="What should change or be fixed?" data-testid="request-text" />
            <div style={st.row}>
              <button style={{ ...btn(false), flex: 1, background: "#2f6df6", borderColor: "#2f6df6", color: "#fff" }}
                onClick={sendRequest} disabled={!requestText.trim()} data-testid="request-send">Send</button>
              <button style={btn(false)} onClick={() => setRequestOpen(false)}>Cancel</button>
            </div>
            <div style={{ ...st.meta, fontSize: 10.5 }}>Saves a request file to Downloads; the next refinement run moves it into the inbox.</div>
          </div>
        </div>
      )}
      {instructionsOpen && (
        <div style={st.overlay}>
          <div style={{ ...st.modal, maxWidth: 560 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ ...st.h, fontSize: 13 }}>How to mark up (read once)</div>
            {instructionsBody}
            <div style={st.row}>
              <button style={{ ...btn(false), flex: 1, background: "#2f6df6", borderColor: "#2f6df6", color: "#fff" }}
                onClick={() => setInstructionsOpen(false)}>
                Got it — start marking up
              </button>
            </div>
            <div style={{ ...st.meta, fontSize: 10.5 }}>This text stays available under the "Instructions" section in the left bar.</div>
          </div>
        </div>
      )}
      {exportModal && (
        <div style={st.overlay} onClick={() => setExportModal(null)}>
          <div style={st.modal} onClick={(e) => e.stopPropagation()}>
            <div style={{ ...st.h, fontSize: 13 }}>{exportModal.title}</div>
            <div style={st.meta}>{exportModal.hint}</div>
            <textarea ref={taRef} readOnly value={exportModal.text} style={st.ta}
              onFocus={(e) => e.target.select()} />
            <div style={st.row}>
              <button style={{ ...btn(false), flex: 1, background: "#2f6df6", borderColor: "#2f6df6", color: "#fff" }} onClick={doCopy}>
                {copyMsg || "Copy to clipboard"}
              </button>
              <button style={btn(false)} onClick={() => downloadFile(exportModal.filename, exportModal.text)}>Download again</button>
              <button style={btn(false)} onClick={() => setExportModal(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
      {importOpen && (
        <div style={st.overlay} onClick={() => setImportOpen(false)}>
          <div style={st.modal} onClick={(e) => e.stopPropagation()}>
            <div style={{ ...st.h, fontSize: 13 }}>Import project</div>
            <div style={st.meta}>Paste the project JSON (from the job folder file) below, or pick the .json file.</div>
            <textarea value={importText} onChange={(e) => setImportText(e.target.value)} style={st.ta} placeholder='{"format":"bml-markup-project", ...}' />
            <div style={st.row}>
              <button style={{ ...btn(false), flex: 1, background: "#2f6df6", borderColor: "#2f6df6", color: "#fff" }}
                onClick={() => importText.trim() && importProject(importText.trim())}>Load pasted JSON</button>
              <label style={{ ...btn(false), flex: 1, textAlign: "center" }}>
                Pick .json file
                <input type="file" accept=".json,application/json,text/plain" style={{ display: "none" }}
                  onChange={(e) => { importFromFile(e.target.files[0]); e.target.value = ""; }} />
              </label>
              <button style={btn(false)} onClick={() => setImportOpen(false)}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </>
  );

  // ---------- v7.5 item 1 — nothing reads state while a number box still has an edit pending ----------
  // commitPendingEdits() pushes every queued number-box value into state and re-renders
  // synchronously (flushSync). A handler that READS job state is then invoked through fresh(), which
  // runs the version of that handler from the render that already holds the committed values —
  // calling the old closure after the flush would read the pre-commit state and race the debounce.
  latest.current = { exportQuantities, exportProject, exportScopeImage, exportScopeImagesPerOverlay, switchFloor, persistMeta, onWheel, onKeyDown, onKeyUp, onCopy };
  latest.current.claudeJob = view === "editor" && !busy && loadedRef.current ? {
    id: jobId, projectText, quantitiesText, renderFloor: renderFloorForClaude,
    floors: floors.map((f) => ({ id: f.id, name: f.name || "", hasMarkup: shapes.some((s) => (s.floorId ?? f.id) === f.id) || markers.some((m) => (m.floorId ?? f.id) === f.id) })),
  } : null;

  // ================= HOME (job list) =================
  if (view === "home") {
    return (
      <div style={{ ...st.app, flexDirection: "column", alignItems: "center", justifyContent: "flex-start", paddingTop: 60 }}>
        <div style={{ width: 460, display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <div style={st.brand}>BML · FLOOR PLAN MARKUP</div>
            <div style={st.meta}>{versionStamp}</div>
          </div>
          {!storageOk && <div style={st.warn}>Persistent storage unavailable in this browser — jobs cannot be saved. You can still mark up and export in one sitting.</div>}
          <button style={{ ...btn(false), background: "#2f6df6", borderColor: "#2f6df6", color: "#fff", padding: "12px" }} onClick={newJob}>
            + New job
          </button>
          <button style={{ ...btn(false), padding: "12px" }} onClick={() => { setCopyMsg(""); setImportOpen(true); }}>
            Import project (paste JSON or pick file)
          </button>
          {reexportPicker("Open PROJECT.json → Export quantities", { padding: "12px" })}
          <div style={{ ...st.row, justifyContent: "space-between" }}>
            <div style={st.h}>Saved jobs ({index.length})</div>
            <input style={{ ...st.input, padding: "5px 8px", fontSize: 12, width: 200 }} placeholder="Search job no. or name…"
              value={jobQuery} onChange={(e) => setJobQuery(e.target.value)} />
          </div>
          {index.length === 0 && <div style={st.meta}>No saved jobs yet. Markup autosaves — you can close and return any time.</div>}
          {index.filter((j) => !jobQuery.trim() || (j.name || "Unnamed job").toLowerCase().includes(jobQuery.trim().toLowerCase())).map((j) => (
            <div key={j.id} style={{ ...st.roomRow, padding: "10px 12px" }}>
              <div style={{ flex: 1, cursor: "pointer" }} onClick={() => openJob(j.id)}>
                <div style={{ fontWeight: 600 }}>{j.name || "Unnamed job"}</div>
                <div style={st.meta}>Saved {new Date(j.savedAt).toLocaleString("en-AU")}</div>
              </div>
              <button style={btn(false)} onClick={() => openJob(j.id)}>Open</button>
              <button style={{ ...btn(false), color: "#c62828" }} onClick={() => deleteJob(j.id)}>Delete</button>
            </div>
          ))}
          {busy && <div style={st.meta}>Loading…</div>}
        </div>
        {modals}
      </div>
    );
  }

  const propertyTotals = computePropertyTotals();
  const insulationTotals = computeInsulationRemoval();
  const equipTotals = computeEquipment();
  // v7.1 — the SAME flags the export carries, shown live. Until now they were invisible until
  // Jordan exported. Clicking a flag focuses the room/floor it names.
  const liveFlags = view === "editor" ? buildExport().flags : [];
  const liveErrors = liveFlags.filter((f) => f.severity === "ERROR").length;
  const focusFlag = async (f) => {
    if (f.floor != null && f.floor !== "") { const fl = floors.find((x) => (x.name || "") === f.floor); if (fl && fl.id !== activeFloor) await switchFloor(fl.id); }
    if (f.room) { const rm = rooms.find((x) => x.name === f.room && (!f.floor || (floors.find((fl) => fl.id === x.floorId)?.name || "") === f.floor)); if (rm) setActiveRoom(rm.id); }
    setCollapsed((c) => ({ ...c, rooms: false }));
  };
  const anyPropertyEntered = propertyTotals.decon_m2 > 0 || insulationTotals.total_m2 > 0 ||
    propertyTotals.floorProt > 0 || equipTotals.any ||
    parseFloat(property.air_mover_units) > 0 ||
    parseFloat(property.dbkii_days) > 0 || parseFloat(property.ac_ducted_units) > 0 ||
    parseFloat(property.ac_duct_removal_rooms) > 0 ||
    parseFloat(property.prv_areas) > 0 || hasContents(property) || wasteOf(property) || property.asbestos_testing;

  // ================= EDITOR =================
  return (
    <div style={st.app}>
      <div style={st.panel} data-left-bar="">
        <div style={{ ...st.row, justifyContent: "space-between" }}>
          <span style={{ ...st.brand, cursor: "pointer" }} onClick={() => { fresh("persistMeta")(); listJobs().then(setIndex); setView("home"); }}>← JOBS</span>
          <span style={{ ...st.meta, color: saveState === "error" || saveState === "conflict" ? "#c62828" : "#5b6270" }}>{saveLabel}</span>
        </div>
        {/* v7.8 item 2 (Jordan 27 Nov 2026) — a request for an app change, saved as a file for the refinement inbox */}
        <button style={{ ...btn(false), padding: "4px 8px", fontSize: 11.5 }} data-testid="request-change"
          onClick={() => { setRequestText(""); setRequestOpen(true); }}>Request a change</button>
        {!storageOk && <div style={st.warn}>No persistence in this browser — export project JSON before closing.</div>}

        <input style={st.input} placeholder="Job — e.g. BMLJ00652 — 12 Sample St" value={jobName} onChange={(e) => setJobName(e.target.value)} />
        {/* v7.5 item 7 — Claims Hero: required, NO default, never inferred from the job name */}
        <div style={{ ...st.row, gap: 6 }} data-ch-choice="">
          <span style={{ ...st.meta, color: property.ch == null ? "#b7791f" : "#1b1e24", fontWeight: 600 }}>Claims Hero job?</span>
          {[[true, "Yes"], [false, "No"]].map(([v, label]) => (
            <label key={label} style={{ display: "flex", gap: 3, alignItems: "center", fontSize: 12, cursor: "pointer" }}>
              <input type="radio" name="claims-hero" checked={property.ch === v} onChange={() => setProp("ch", v)} /> {label}
            </label>
          ))}
          {property.ch == null && <span style={{ ...st.meta, fontSize: 10.5, color: "#b7791f" }}>not set — choose one</span>}
        </div>

        {/* ---------- floors strip (v5.0) ---------- */}
        <div style={st.section}>
          <div style={{ ...st.h, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>FLOORS</span>
            <button style={{ ...btn(false), padding: "2px 6px", fontSize: 11 }} onClick={addFloor}
              disabled={floors.length >= MAX_FLOORS} title={`Up to ${MAX_FLOORS} floors per job`}>+ Add floor</button>
          </div>
          {floors.map((f, i) => {
            const active = f.id === activeFloor;
            const nR = rooms.filter((r) => r.floorId === f.id).length;
            const nS = shapes.filter((s) => s.floorId === f.id).length;
            return (
              <div key={f.id} style={{ ...st.roomRow, outline: active ? "1px solid #6ea8fe" : "none", cursor: "pointer" }}
                onClick={() => fresh("switchFloor")(f.id)}>
                <input value={f.name} onClick={(e) => e.stopPropagation()}
                  placeholder="label… (e.g. G / L1 / L2)"
                  onChange={(e) => renameFloor(f.id, e.target.value)}
                  style={{ flex: 1, minWidth: 0, background: "transparent", border: "none", borderBottom: "1px dashed #9aa3b0", color: "#1b1e24", fontSize: 13, padding: "2px 0" }} />
                <span style={{ ...st.meta, fontSize: 10 }} title="rooms · shapes on this floor">{nR}r·{nS}s</span>
                {!f.scale && (nR > 0 || nS > 0) && <span title="This floor is not calibrated — its quantities are invalid" style={{ color: "#b7791f", fontSize: 11 }}>⚠</span>}
                <span title="Move up" style={{ cursor: "pointer", opacity: i === 0 ? 0.25 : 0.7 }}
                  onClick={(e) => { e.stopPropagation(); moveFloor(f.id, -1); }}>▲</span>
                <span title="Move down" style={{ cursor: "pointer", opacity: i === floors.length - 1 ? 0.25 : 0.7 }}
                  onClick={(e) => { e.stopPropagation(); moveFloor(f.id, 1); }}>▼</span>
                <span title="Delete this floor" style={{ cursor: "pointer", opacity: 0.7 }}
                  onClick={(e) => { e.stopPropagation(); deleteFloor(f.id); }}>✕</span>
              </div>
            );
          })}
          <div style={{ ...st.meta, fontSize: 10.5 }}>
            Each floor has its OWN plan image and calibration. Labels are yours — the app never names a floor.
          </div>
        </div>

        {!img && (
          <label style={st.drop}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); loadImageFile(e.dataTransfer.files[0]); }}>
            Paste (Ctrl+V), drop, or click to load a floor plan image
            <input type="file" accept="image/*" data-testid="plan-file-input" style={{ display: "none" }} onChange={(e) => loadImageFile(e.target.files[0])} />
          </label>
        )}

        <div style={st.section}>
          {sectionHead("cal", "1 · Calibrate")}
          {!collapsed.cal && (
            <>
              <button style={btn(tool === "calibrate")} onClick={() => setTool("calibrate")} disabled={!img}>
                Draw calibration line along a known wall
              </button>
              {calLine && (
                <div style={st.row}>
                  {/* v7.5 item 1 — deliberately NOT a NumField: this is the argument to the Set
                      button, not stored job data. Committing it per keystroke would recalibrate
                      the floor mid-typing (e.g. "3" on the way to "3.6"). */}
                  <input data-numfield-exempt="calibration input — applied by Set" style={{ ...st.input, flex: 1 }} placeholder="Wall length" value={calInput} onChange={(e) => setCalInput(e.target.value)} inputMode="decimal" />
                  <select style={st.selectEl} value={calUnit} onChange={(e) => setCalUnit(e.target.value)}>
                    <option value="m">m</option><option value="mm">mm</option>
                  </select>
                  <button style={btn(false)} onClick={applyScale}>Set</button>
                </div>
              )}
              <div style={st.meta}>
                {scale
                  ? <>Scale locked: 1 px = {fmt(scale * 1000, 1)} mm. Cross-check with Measure before drawing.</>
                  : <span style={{ color: "#b7791f" }}>Not calibrated — quantities disabled.</span>}
              </div>
              <button style={btn(tool === "measure")} onClick={() => setTool("measure")} disabled={!scale}>
                Measure (check tool){measure && scale ? ` — ${fmt(measLen * scale)} m` : ""}
              </button>
            </>
          )}
        </div>

        <div style={st.section}>
          {sectionHead("rooms", "2 · Rooms")}
          {!collapsed.rooms && (
            <>
              <div style={st.row}>
                <input style={{ ...st.input, flex: 1 }} placeholder="Add room…" value={newRoom}
                  onChange={(e) => setNewRoom(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addRoom(e.currentTarget.value)} />
                <button style={btn(false)} onClick={() => addRoom()}>Add</button>
              </div>
              {/* v6.0 — only ROOF voids are rooms. A ceiling void between storeys is scoped with
                  the strip-ceiling shape and its insulation option, not as a room. */}
              <div style={st.row}>
                <button style={{ ...btn(false), flex: 1 }} onClick={() => addVoidRoom()}
                  title="Creates a roof void room on this floor using the name typed above">+ Add roof void room</button>
                <button style={{ ...btn(false), flex: 1 }} onClick={() => addVoidRoom(undefined, "subfloor")} data-testid="add-subfloor"
                  title="Creates a subfloor void (crawlspace) room on this floor using the name typed above">+ Add subfloor void room</button>
              </div>
              <div style={{ ...st.meta, fontSize: 10.5 }}>
                Roof void = between the top floor and the roof. A ceiling void between storeys is NOT a roof void —
                scope that with the strip-ceiling shape and its insulation option.
              </div>
              {/* v7.1 — two-line room row. v7.0 crammed name · CH · PL · EL · EF · PF · 👁 · ✕ into one
                  340 px line and the name input (flex:1, minWidth:0) collapsed to nothing. */}
              {rooms.filter((r) => (r.floorId ?? activeFloor) === activeFloor).map((r) => {
                const mk = markers.filter((m) => m.room === r.id).length;
                const upd = (patch) => setRooms((a) => a.map((x) => x.id === r.id ? { ...x, ...patch } : x));
                const tiny = { display: "flex", alignItems: "center", gap: 3, fontSize: 10.5, color: "#5b6270" };
                return (
                  <div key={r.id} style={{ ...st.roomRow, flexDirection: "column", alignItems: "stretch", gap: 5,
                      outline: activeRoom === r.id ? "1px solid #6ea8fe" : "none", opacity: hiddenRooms.has(r.id) ? 0.55 : 1 }}
                    onClick={() => { commitPendingEdits(); setActiveRoom(r.id); }}>
                    <div style={st.row}>
                      <input value={r.name} onClick={(e) => e.stopPropagation()} placeholder="room name"
                        onChange={(e) => upd({ name: e.target.value })}
                        style={{ flex: 1, minWidth: 80, background: "transparent", border: "none", borderBottom: "1px dashed #9aa3b0", color: "#1b1e24", fontSize: 13, padding: "2px 0" }} />
                      {r.void_type && (
                        <span title={`Exported as void_type "${r.void_type}" — the engine keys off this, not the name`}
                          style={{ fontSize: 9.5, padding: "1px 4px", borderRadius: 3, background: "#795548", color: "#fff", whiteSpace: "nowrap" }}>
                          {voidBadge(r.void_type)}
                        </span>
                      )}
                      {mk > 0 && <span title={`${mk} equipment marker${mk === 1 ? "" : "s"} in this room`} style={{ ...st.meta, fontSize: 10.5, whiteSpace: "nowrap" }}>{mk} ⚙</span>}
                      <span title="Toggle this room's shapes on canvas" style={{ cursor: "pointer", opacity: hiddenRooms.has(r.id) ? 1 : 0.5 }}
                        onClick={(e) => { e.stopPropagation(); toggleHiddenRoom(r.id); }}>👁</span>
                      <span title="Delete this room" style={{ cursor: "pointer", opacity: 0.6 }}
                        onClick={(e) => { e.stopPropagation(); deleteRoom(r.id); }}>✕</span>
                    </div>
                    <div style={{ ...st.row, gap: 8, flexWrap: "wrap" }} onClick={(e) => e.stopPropagation()}>
                      <label style={tiny} title="Ceiling height (m)">CH
                        <NumField style={{ ...st.chInput, ...(parseFloat(r.ch) > 0 ? {} : { borderColor: "#c62828", background: "#fdecea" }) }} positive data-testid="room-ch"
                          value={r.ch ?? ""} onCommit={(v) => upd({ ch: v })} />m
                      </label>
                      <label style={tiny} title="Plumbing isolation"><input type="checkbox" checked={!!r.plumbIso} onChange={(e) => upd({ plumbIso: e.target.checked })} />PL</label>
                      {/* v7.8 item 10(a) — a void room takes circuit board isolation, not per-fitting iso
                          (BMLJ00830/00831). EL / EF still show on a void room saved with EL ticked, so it can be unticked. */}
                      {(!r.void_type || r.elecIso) && (
                        <label style={tiny} title="Electrical isolation"><input type="checkbox" checked={!!r.elecIso} onChange={(e) => upd({ elecIso: e.target.checked })} />EL</label>
                      )}
                      {r.void_type && (
                        <label style={tiny} title="Circuit board isolation for works in this void (priced once, not per fitting)">
                          <input type="checkbox" data-testid="board-iso" checked={!!r.boardIso} onChange={(e) => upd({ boardIso: e.target.checked })} />Board iso
                        </label>
                      )}
                      {/* v7.9 item 15a — "Visibly affected only": the assessor types the affected m² on the void room */}
                      {r.void_type && property.roof_void_mode === "visibly_affected" && (
                        <label style={tiny} title="Visibly affected area of this void (m²). Priced as decon instead of the whole drawn void.">Affected
                          <NumField style={{ ...st.chInput, width: 44 }} data-testid="void-affected" value={r.affected_m2 ?? ""} onCommit={(v) => upd({ affected_m2: v })} />m²
                        </label>
                      )}
                      {/* v7.0 item 9 — EF = electrical fittings on linings being stripped; PF = plumbing fixtures */}
                      {(!r.void_type || r.elecIso) && (
                        <label style={tiny} title="Electrical fittings on linings being stripped (count)">EF
                          <NumField style={{ ...st.chInput, width: 30 }} value={r.elecFittings ?? ""} inputMode="numeric" onCommit={(v) => upd({ elecFittings: v })} />
                        </label>
                      )}
                      <label style={tiny} title="Plumbing fixtures (count — plumbing prices base + per fixture)">PF
                        <NumField style={{ ...st.chInput, width: 30 }} value={r.plumbFixtures ?? ""} inputMode="numeric" onCommit={(v) => upd({ plumbFixtures: v })} />
                      </label>
                    </div>
                  </div>
                );
              })}
              <label style={{ ...st.meta, display: "flex", gap: 6, alignItems: "center", cursor: "pointer" }} title="Dim every room except the active one (display only — never affects quantities)">
                <input type="checkbox" checked={isolate} onChange={(e) => setIsolate(e.target.checked)} /> Isolate active room on canvas
              </label>
              <div style={st.meta}>Active room is tagged onto every new shape.</div>
            </>
          )}
        </div>

        <div style={st.section}>
          {sectionHead("markup", "3 · Mark up scope")}
          {!collapsed.markup && (
            <>
              <div style={st.chips}>
                {LEFT_BAR_CATS.map((c) => (
                  <button key={c.id} style={chip(c, tool === "draw" && activeCat === c.id, drawLock)} title="Double-click to keep drawing"
                    data-cat={c.id} onClick={() => { setActiveCat(c.id); setTool("draw"); setDrawLock(false); }} onDoubleClick={() => setDrawLock(true)} disabled={!img}>
                    <span style={{ ...st.swatch, background: c.color, opacity: (c.kind === "fill" ? 0.8 : 1) * (hiddenCats.has(c.id) ? 0.35 : 1), height: c.kind === "line" ? 3 : 12 }} />
                    <span style={{ opacity: hiddenCats.has(c.id) ? 0.5 : 1 }}>{c.label}</span>
                    <span onClick={(e) => { e.stopPropagation(); toggleHiddenCat(c.id); }} onDoubleClick={(e) => e.stopPropagation()} title="Toggle visibility on canvas"
                      style={{ marginLeft: 2, opacity: hiddenCats.has(c.id) ? 1 : 0.5, cursor: "pointer" }}>👁</span>
                  </button>
                ))}
              </div>
              {/* v7.0 item 1 — covering REQUIRED on floor-strip scope; strip rate depends on it */}
              {activeCat === "floor_strip" && (
                <div style={st.selBox}>
                  <div style={st.row}>
                    <span style={st.meta}>Floor covering:</span>
                    <select style={{ ...st.selectEl, flex: 1 }} value={floorCov} onChange={(e) => setFloorCov(e.target.value)}>
                      <option value="">— select covering —</option>
                      {FLOOR_COVERINGS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                    </select>
                  </div>
                  {!floorCov && <div style={{ ...st.meta, color: "#b7791f" }}>No covering selected — new shapes will need one set before export (the strip rate depends on it).</div>}
                </div>
              )}
              {activeCat === "wall_strip" && (
                <div style={st.selBox}>
                  <div style={st.row}>
                    <span style={st.meta}>New wall height:</span>
                    <select style={{ ...st.selectEl, flex: 1 }} value={String(wallHgt)}
                      onChange={(e) => setWallHgt(e.target.value === "full" ? "full" : parseFloat(e.target.value))} disabled={wallSkirtingOnly}>
                      {HEIGHTS.map((h) => <option key={h.value} value={h.value}>{h.label}</option>)}
                    </select>
                  </div>
                  <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 11.5 }}>
                    <input type="checkbox" checked={wallCornice} disabled={wallSkirtingOnly} onChange={(e) => setWallCornice(e.target.checked)} /> Include cornice
                  </label>
                  <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 11.5 }}>
                    <input type="checkbox" checked={wallSkirting} onChange={(e) => setWallSkirting(e.target.checked)} /> Include skirting
                  </label>
                  <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 11.5 }}>
                    <input type="checkbox" checked={wallSkirtingOnly} onChange={(e) => setWallSkirtingOnly(e.target.checked)} /> Skirting only (no wall lining)
                  </label>
                  {/* v7.5 item 3 — a skirting-only removal never opens the cavity */}
                  <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 11.5 }}>
                    <input type="checkbox" checked={wallInsulation && !wallSkirtingOnly} disabled={wallSkirtingOnly} onChange={(e) => setWallInsulation(e.target.checked)} /> Remove insulation from wall cavity
                  </label>
                </div>
              )}
              {/* v7.8 item 6 — containment method for NEW barrier lines (zip wall default) */}
              {activeCat === "containment" && (
                <div style={st.selBox}>
                  <div style={st.row}>
                    <span style={st.meta}>New barrier method:</span>
                    <select style={{ ...st.selectEl, flex: 1 }} value={containMethod} onChange={(e) => setContainMethod(e.target.value)} data-testid="contain-method-new">
                      {CONTAIN_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                    </select>
                  </div>
                </div>
              )}
              {/* v6.0 — which roof void room new roof-void shapes bind to. Only needed when the
                  floor has more than one; with exactly one it binds automatically, with none the
                  draw offers to create it. */}
              {activeCat === "roof_void_decon" && (
                <div style={st.selBox}>
                  {roofVoidRoomsHere.length > 1 ? (
                    <div style={st.row}>
                      <span style={st.meta}>Roof void room:</span>
                      <select style={{ ...st.selectEl, flex: 1 }} value={resolvedRoofVoidRoom?.id ?? ""}
                        onChange={(e) => setRoofVoidTarget(e.target.value ? Number(e.target.value) : null)}>
                        <option value="">— pick which —</option>
                        {roofVoidRoomsHere.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                      </select>
                    </div>
                  ) : (
                    <div style={{ ...st.meta, fontSize: 11 }}>
                      {roofVoidRoomsHere.length === 1
                        ? <>Binds to roof void room <strong>{roofVoidRoomsHere[0].name}</strong>.</>
                        : <span style={{ color: "#b7791f" }}>No roof void room on this floor — drawing will offer to create one.</span>}
                    </div>
                  )}
                </div>
              )}
              {INSULATION_CATS.has(activeCat) && (
                <div style={st.selBox}>
                  <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 11.5 }}>
                    <input type="checkbox" checked={roofInsulation} onChange={(e) => setRoofInsulation(e.target.checked)} /> Include insulation removal
                  </label>
                  {roofInsulation && (
                    <div style={st.row}>
                      <span style={st.meta}>Insulation type:</span>
                      <select style={{ ...st.selectEl, flex: 1 }} value={roofInsulationType} onChange={(e) => setRoofInsulationType(e.target.value)}>
                        {INSULATION_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                      </select>
                    </div>
                  )}
                </div>
              )}
              {activeCat === "cabinetry" && (
                <div style={st.selBox}>
                  <div style={st.row}>
                    <span style={st.meta}>New cabinetry height:</span>
                    <select style={{ ...st.selectEl, flex: 1 }} value={cabHgt} onChange={(e) => setCabHgt(e.target.value)}>
                      <option value="">— select height —</option>
                      {CAB_HEIGHTS.map((h) => <option key={h.value} value={h.value}>{h.label}</option>)}
                      <option value="custom">Custom…</option>
                    </select>
                  </div>
                  {cabHgt === "custom" && (
                    <div style={st.row}>
                      <span style={st.meta}>Height (m):</span>
                      <NumField style={{ ...st.input, flex: 1 }} value={cabHgtCustom} onCommit={setCabHgtCustom} />
                    </div>
                  )}
                  {!cabHgt && <div style={{ ...st.meta, color: "#b7791f" }}>No height selected — new shapes will need one set before export (face area cannot price a footprint).</div>}
                </div>
              )}
              {/* v7.0 item 8 — equipment markers: pick a kind, click the plan to place. Fixed-size
                  point markers, room = active room, multiple per room. */}
              <div style={{ ...st.row, marginTop: 4, justifyContent: "space-between" }}>
                <span style={st.meta}>Equipment markers (click plan to place — tagged to the active room):</span>
                <label style={{ ...st.meta, display: "flex", gap: 4, alignItems: "center" }} title="Marker footprint on the plan — S 0.22 m · M 0.32 m · L 0.45 m. Display preference; never affects quantities.">
                  Size
                  <select style={{ ...st.selectEl, padding: "2px 4px", fontSize: 11 }} value={markerSize} onChange={(e) => setMarkerSize(e.target.value)}>
                    {Object.keys(MARKER_SIZES_M).map((k) => <option key={k} value={k}>{k}</option>)}
                  </select>
                </label>
              </div>
              <div style={st.chips}>
                {MARKER_KINDS.map((k) => (
                  <button key={k.id} style={chip({ color: "#5b6270" }, tool === "marker" && activeMarkerKind === k.id, drawLock)}
                    data-marker={k.id} onClick={() => { setActiveMarkerKind(k.id); setTool("marker"); setDrawLock(false); }} onDoubleClick={() => setDrawLock(true)} disabled={!img}
                    title={k.label}>
                    <img src={k.icon} alt="" style={{ width: 16, height: 16 }} />
                    <span>{k.label}</span>
                  </button>
                ))}
              </div>
              {/* v8.0 — Select, Pan, Undo and Redo live on the canvas toolbar; the shortcut list is under Instructions */}
              {(hiddenCats.size > 0 || hiddenRooms.size > 0) && <button style={btn(false)} onClick={showAll}>Show all</button>}
              {selection.length > 1 && (
                <div style={st.selBox} data-testid="multi-selection">
                  <div style={st.meta}>{selection.length} selected</div>
                  <div style={st.row}>
                    <select style={{ ...st.selectEl, flex: 1 }} value="" data-testid="multi-room"
                      onChange={(e) => {
                        if (!e.target.value) return;
                        const v = e.target.value === "none" ? null : Number(e.target.value), ss = selShapeIds(), ms = selMarkerIds();
                        pushUndo();
                        setShapes((a) => a.map((s) => ss.has(s.id) ? { ...s, room: v } : s));
                        setMarkers((a) => a.map((m) => ms.has(m.id) ? { ...m, room: v } : m));
                      }}>
                      <option value="">Move to room…</option>
                      <option value="none">Unassigned</option>
                      {rooms.filter((r) => (r.floorId ?? activeFloor) === activeFloor).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                    </select>
                    <button style={btn(false)} onClick={deleteSelection}>Delete</button>
                  </div>
                </div>
              )}
              {sel && (
                <div style={st.selBox}>
                  <div style={st.meta}>Selected: {catById(sel.cat).label} — {shapeLabel(sel)}</div>
                  {sel.cat === "wall_strip" && (
                    <>
                      <div style={st.row}>
                        <span style={st.meta}>Height:</span>
                        <select style={{ ...st.selectEl, flex: 1 }} value={String(sel.hgt ?? "full")} disabled={!!sel.skirtingOnly}
                          onChange={(e) => { pushUndo(); const v = e.target.value === "full" ? "full" : parseFloat(e.target.value); setShapes((a) => a.map((s) => s.id === sel.id ? { ...s, hgt: v } : s)); }}>
                          {HEIGHTS.map((h) => <option key={h.value} value={h.value}>{h.label}</option>)}
                        </select>
                      </div>
                      <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 11.5 }}>
                        <input type="checkbox" checked={!!sel.cornice} disabled={!!sel.skirtingOnly}
                          onChange={(e) => { pushUndo(); const v = e.target.checked; setShapes((a) => a.map((s) => s.id === sel.id ? { ...s, cornice: v } : s)); }} /> Include cornice
                      </label>
                      <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 11.5 }}>
                        <input type="checkbox" checked={!!sel.skirting}
                          onChange={(e) => { pushUndo(); const v = e.target.checked; setShapes((a) => a.map((s) => s.id === sel.id ? { ...s, skirting: v } : s)); }} /> Include skirting
                      </label>
                      <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 11.5 }}>
                        <input type="checkbox" checked={!!sel.skirtingOnly}
                          onChange={(e) => { pushUndo(); const v = e.target.checked; setShapes((a) => a.map((s) => s.id === sel.id ? { ...s, skirtingOnly: v, ...(v ? { insulationRemoval: false } : {}) } : s)); }} /> Skirting only
                      </label>
                      {/* v7.5 item 3 — wall-cavity insulation on THIS line (disabled + false on skirting-only) */}
                      <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 11.5 }}>
                        <input type="checkbox" checked={wallInsulationOn(sel)} disabled={!!sel.skirtingOnly}
                          onChange={(e) => { pushUndo(); const v = e.target.checked; setShapes((a) => a.map((s) => s.id === sel.id ? { ...s, insulationRemoval: v } : s)); }} /> Remove insulation from wall cavity
                      </label>
                      {/* v8.2 (Jordan 23 Dec 2026) — back-to-back walls are found from the drawing (wallPairs.js);
                          the tick corrects one that isn't the same wall, and the room that counts it can be switched. */}
                      {!sel.skirtingOnly && sel.type === "line" && (() => {
                        const roomName = (rid) => rooms.find((r) => r.id === rid)?.name || "no room";
                        const mine = (p) => p.a.id === sel.id || p.b.id === sel.id;
                        const rows = [...wallPairList.pairs.filter(mine).map((p) => ({ ...p, on: true })), ...wallPairList.dismissed.filter(mine)];
                        const edit = (fn) => { pushUndo(); setShapes(fn); };
                        return (
                          <div style={{ display: "flex", flexDirection: "column", gap: 4 }} data-testid="both-faces">
                            {!rows.length && <span style={st.meta}>Back to back: none found. A strip on the other side of this wall (within 250 mm) is picked up by itself.</span>}
                            {rows.map((p) => {
                              const other = p.a.id === sel.id ? p.b : p.a;
                              return (
                                <div key={other.id} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                                  <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 11.5 }}>
                                    <input type="checkbox" checked={!!p.on} data-testid="both-faces-tick"
                                      onChange={(e) => { const v = e.target.checked; edit((s) => setPaired(s, sel.id, other.id, v)); }} />
                                    Same wall as {roomName(other.room)}, {fmt(p.sharedM)} m shared
                                  </label>
                                  {p.on && (
                                    <span style={st.meta}>
                                      {fmt(p.frameM2)} m² cavity counted once, in {roomName(p.owner.room)}{wallInsulationOn(p.a) && wallInsulationOn(p.b) ? ", insulation too" : ""}{" "}
                                      {p.a.room !== p.b.room && (
                                        <button type="button" style={{ fontSize: 11 }} data-testid="both-faces-owner"
                                          onClick={() => { const to = p.owner.id === sel.id ? other : sel; edit((s) => setCavityOwner(s, to.id, to.id === sel.id ? other.id : sel.id)); }}>
                                          Count it in {roomName((p.owner.id === sel.id ? other : sel).room)} instead
                                        </button>
                                      )}
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()}
                    </>
                  )}
                  {INSULATION_CATS.has(sel.cat) && (
                    <>
                      <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 11.5 }}>
                        <input type="checkbox" checked={!!sel.insulation}
                          onChange={(e) => { pushUndo(); const v = e.target.checked; setShapes((a) => a.map((s) => s.id === sel.id ? { ...s, insulation: v } : s)); }} /> Include insulation removal
                      </label>
                      {sel.insulation && (
                        <div style={st.row}>
                          <span style={st.meta}>Insulation type:</span>
                          <select style={{ ...st.selectEl, flex: 1 }} value={sel.insulationType || "batts"}
                            onChange={(e) => { pushUndo(); const v = e.target.value; setShapes((a) => a.map((s) => s.id === sel.id ? { ...s, insulationType: v } : s)); }}>
                            {INSULATION_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                          </select>
                        </div>
                      )}
                    </>
                  )}
                  {sel.cat === "cabinetry" && (() => {
                    const isPreset = CAB_HEIGHTS.some((h) => h.value === String(sel.cabH));
                    const selectVal = isPreset ? String(sel.cabH) : (sel.cabH ? "custom" : "");
                    return (
                      <>
                        <div style={st.row}>
                          <span style={st.meta}>Height:</span>
                          <select style={{ ...st.selectEl, flex: 1 }} value={selectVal}
                            onChange={(e) => { pushUndo(); const v = e.target.value; const next = v === "custom" ? "" : v; setShapes((a) => a.map((s) => s.id === sel.id ? { ...s, cabH: next } : s)); }}>
                            <option value="">— select height —</option>
                            {CAB_HEIGHTS.map((h) => <option key={h.value} value={h.value}>{h.label}</option>)}
                            <option value="custom">Custom…</option>
                          </select>
                        </div>
                        {(selectVal === "custom") && (
                          <div style={st.row}>
                            <span style={st.meta}>Height (m):</span>
                            <NumField key={sel.id} style={{ ...st.input, flex: 1 }} value={sel.cabH ?? ""}
                              onCommit={(v) => { pushUndo(); setShapes((a) => a.map((s) => s.id === sel.id ? { ...s, cabH: v } : s)); }} />
                          </div>
                        )}
                        {!sel.cabH && <div style={{ ...st.meta, color: "#b7791f" }}>No height set — this shape exports as a hard ERROR (face area cannot price a footprint).</div>}
                      </>
                    );
                  })()}
                  {/* v7.9 item 15b — a contingent strip on a wall is full height (long side x room CH) */}
                  {sel.cat === "contingent" && isArea(sel) && (
                    <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 11.5 }}>
                      <input type="checkbox" data-testid="cont-on-wall" checked={!!sel.onWall}
                        onChange={(e) => { pushUndo(); const v = e.target.checked; setShapes((a) => a.map((s) => s.id === sel.id ? { ...s, onWall: v } : s)); }} /> On wall (full height)
                    </label>
                  )}
                  {sel.cat === "condition2" && (
                    <div style={st.row}>
                      <span style={st.meta}>Surfaces:</span>
                      <select style={{ ...st.selectEl, flex: 1, minWidth: 0 }} data-testid="c2-surfaces" value={sel.c2Surfaces || "all"}
                        onChange={(e) => { pushUndo(); const v = e.target.value; setShapes((a) => a.map((s) => { if (s.id !== sel.id) return s;
                          const n = { ...s }; if (v === "all") delete n.c2Surfaces; else n.c2Surfaces = v; return n; })); }}>
                        <option value="all">all (floor, ceiling, walls)</option>
                        <option value="ceiling">ceiling only</option>
                        <option value="floor">floor only</option>
                      </select>
                    </div>
                  )}
                  {sel.cat === "condition2" && !sel.c2Surfaces && (
                    <div style={st.row}>
                      <span style={st.meta}>Height override (m):</span>
                      <NumField key={sel.id} allowEmpty style={{ ...st.input, flex: 1 }} placeholder={`Room default (${roomCH(sel.room)})`} value={sel.c2H ?? ""}
                        onCommit={(v) => { pushUndo(); setShapes((a) => a.map((s) => s.id === sel.id ? { ...s, c2H: v } : s)); }} />
                    </div>
                  )}
                  {/* v7.0 item 1 — covering on THIS floor-strip shape (required before export) */}
                  {sel.cat === "floor_strip" && (
                    <>
                      <div style={st.row}>
                        <span style={st.meta}>Floor covering:</span>
                        <select style={{ ...st.selectEl, flex: 1 }} value={sel.floorCov ?? ""}
                          onChange={(e) => { pushUndo(); const v = e.target.value; setShapes((a) => a.map((s) => s.id === sel.id ? { ...s, floorCov: v } : s)); }}>
                          <option value="">— select covering —</option>
                          {FLOOR_COVERINGS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                        </select>
                      </div>
                      {!sel.floorCov && <div style={{ ...st.meta, color: "#b7791f" }}>No covering set — this shape exports as a hard ERROR (the strip rate depends on it).</div>}
                    </>
                  )}
                  {/* v7.0 item 9 — optional zone id so a multi-room containment zone exports as
                      ONE consolidated zone instead of a per-room reconstruction downstream */}
                  {sel.cat === "containment" && (
                    <div style={st.row}>
                      <span style={st.meta}>Method:</span>
                      <select style={{ ...st.selectEl, flex: 1 }} value={containMethodOf(sel)} data-testid="contain-method-sel"
                        onChange={(e) => { pushUndo(); const v = e.target.value; setShapes((a) => a.map((s) => s.id === sel.id ? { ...s, containMethod: v } : s)); }}>
                        {CONTAIN_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                      </select>
                    </div>
                  )}
                  {sel.cat === "containment" && (
                    <div style={st.row}>
                      <span style={st.meta}>Zone (optional):</span>
                      <input style={{ ...st.input, flex: 1 }} placeholder="e.g. Zone A — kitchen + hall" value={sel.zone ?? ""}
                        onChange={(e) => { pushUndo(); const v = e.target.value; setShapes((a) => a.map((s) => s.id === sel.id ? { ...s, zone: v } : s)); }} />
                    </div>
                  )}
                  <div style={st.row}>
                    <select style={{ ...st.selectEl, flex: 1 }} value={sel.room ?? ""}
                      onChange={(e) => { pushUndo(); const v = e.target.value ? Number(e.target.value) : null; setShapes((a) => a.map((s) => s.id === sel.id ? { ...s, room: v } : s)); }}>
                      <option value="">Unassigned</option>
                      {/* Active floor's rooms ONLY. Reassigning a shape to a room on another
                          floor would keep its coordinates in this floor's pixel space while
                          quantifying them at the other floor's scale — silent cross-floor
                          mispricing reached through the UI instead of a missed call site. */}
                      {rooms.filter((r) => (r.floorId ?? activeFloor) === activeFloor).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                    </select>
                    <button style={btn(false)} onClick={() => { pushUndo(); setShapes((a) => a.filter((s) => s.id !== sel.id)); setSelId(null); }}>Delete</button>
                  </div>
                </div>
              )}
              {/* v7.0 item 8 — selected equipment marker */}
              {selMarker && (() => {
                const kind = markerKindById(selMarker.kind);
                return (
                  <div style={st.selBox}>
                    <div style={{ ...st.meta, display: "flex", alignItems: "center", gap: 6 }}>
                      <img src={kind.icon} alt="" style={{ width: 18, height: 18 }} />
                      Selected marker: {kind.label}
                    </div>
                    {kind.hasHeatMats && (
                      <>
                        <div style={st.row}>
                          <span style={st.meta}>Heat mats (m²):</span>
                          <NumField key={selMarker.id} style={{ ...st.input, flex: 1 }} value={selMarker.heatMatsM2 ?? ""}
                            onCommit={(v) => { pushUndo(); setMarkers((a) => a.map((m) => m.id === selMarker.id ? { ...m, heatMatsM2: v } : m)); }} />
                        </div>
                        {!(parseFloat(selMarker.heatMatsM2) > 0) && <div style={{ ...st.meta, color: "#b7791f" }}>Heat mats m² is required — blank exports a hard ERROR and contributes zero.</div>}
                      </>
                    )}
                    <div style={st.row}>
                      <select style={{ ...st.selectEl, flex: 1 }} value={selMarker.room ?? ""}
                        onChange={(e) => { pushUndo(); const v = e.target.value ? Number(e.target.value) : null; setMarkers((a) => a.map((m) => m.id === selMarker.id ? { ...m, room: v } : m)); }}>
                        <option value="">Unassigned</option>
                        {rooms.filter((r) => (r.floorId ?? activeFloor) === activeFloor).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                      </select>
                      <button style={btn(false)} onClick={() => { pushUndo(); setMarkers((a) => a.filter((m) => m.id !== selMarker.id)); setSelMarkerId(null); }}>Delete</button>
                    </div>
                  </div>
                );
              })()}
            </>
          )}
        </div>

        {/* v7.8 item 3 (Jordan 9 Oct 2026) — assessment findings: where a finding sits on the plan.
            Never equipment, never counted, never priced; exported as findings[]. */}
        <div style={st.section}>
          {sectionHead("findings", "Assessment findings")}
          {!collapsed.findings && (
            <>
              <div style={st.meta}>Click the plan to place — tagged to the active room. Never counted or priced.</div>
              <div style={st.chips} data-testid="findings-chips">
                {FINDING_KINDS.map((k) => (
                  <button key={k.id} style={chip({ color: "#5b6270" }, tool === "marker" && activeMarkerKind === k.id, drawLock)}
                    data-marker={k.id} onClick={() => { setActiveMarkerKind(k.id); setTool("marker"); setDrawLock(false); }} onDoubleClick={() => setDrawLock(true)} disabled={!img}
                    title={k.label}>
                    <img src={k.icon} alt="" style={{ width: 16, height: 16 }} />
                    <span>{k.label}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        {/* v7.0 item 6 — the long instructions live here (collapsed by default) + in the
            first-open modal; they no longer squat permanently in the bar */}
        <div style={st.section}>
          {sectionHead("instructions", "Instructions")}
          {!collapsed.instructions && instructionsBody}
        </div>

        <div style={st.section}>
          {sectionHead("property", "4 · Property scope")}
          {!collapsed.property && (
            <>
              {/* v7.0 item 8 — unit counts now come from PLACED MARKERS (section 3); only the
                  job-level ×days inputs remain here. Live totals shown so what will export is
                  visible while placing. */}
              <div style={{ ...st.meta, fontSize: 10.5, marginTop: 2 }}>
                Equipment counts come from markers on the plan (section 3). Days are job-level:
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4 }}>
                {propNumField(`AFD days (${equipTotals.totals.afd_count} placed)`, "afd_days")}
                {propNumField(`Dehum days (${equipTotals.totals.dehumidifier_count} placed)`, "dehum_days")}
                {propNumField(`Drymatic days (${equipTotals.totals.drymatic_boost_count} placed)`, "drymatic_days")}
                {propNumField("DBKII days", "dbkii_days")}
                {propNumField("Air mover units", "air_mover_units")}
                {propNumField("× days", "air_mover_days")}
                {/* v7.0 item 3 — the entered number must match how PRV is priced: ALL sampled
                    areas, outdoor control included */}
                {propNumField("PRV areas — TOTAL sampled areas incl. the outdoor control (e.g. 6 indoor + 1 outdoor = enter 7)", "prv_areas")}
                {propNumField("AC ducted decontamination", "ac_ducted_units")}
                {propNumField("AC duct removal rooms", "ac_duct_removal_rooms")}
              </div>
              {Object.keys(property).some((k) => k.startsWith("legacy_") && parseFloat(property[k]) > 0) && (
                <div style={{ ...st.warn, fontSize: 11 }}>
                  This job carries pre-v7.0 equipment unit counts ({Object.keys(property).filter((k) => k.startsWith("legacy_") && parseFloat(property[k]) > 0).map((k) => `${k.replace("legacy_", "")}=${property[k]}`).join(", ")}).
                  They export under equipment_legacy with a hard ERROR until you place the equivalent markers / enter drying mats m² — then
                  <button style={{ ...btn(false), marginLeft: 6, padding: "1px 6px", fontSize: 10.5 }}
                    onClick={() => setProperty((p) => { const n = { ...p }; for (const k of Object.keys(n)) if (k.startsWith("legacy_")) delete n[k]; return n; })}>
                    clear legacy counts
                  </button>
                </div>
              )}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 3 }}>
                {propCheckField("Asbestos testing", "asbestos_testing")}
              </div>
              {property.asbestos_testing && propNumField("Asbestos tests (count)", "asbestos_tests")}
              <div style={st.row}>
                <span style={st.meta}>Waste:</span>
                <select style={{ ...st.selectEl, flex: 1, minWidth: 0 }} data-testid="waste-sel" value={wasteOf(property)} onChange={(e) => setProp("waste_method", e.target.value)}>
                  {WASTE_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
              </div>
              {(() => {
                const chosen = contentsOf(property), stored = contentsStored(property);
                const save = (c) => setProperty((p) => ({ ...p, contents: c, contents_mapped: false }));
                return (
                  <>
                    <div style={st.row}>
                      <span style={st.meta}>Contents base:</span>
                      <select style={{ ...st.selectEl, flex: 1, minWidth: 0 }} data-testid="contents-base" value={chosen.base} onChange={(e) => save(setContentsBase(stored, e.target.value))}>
                        {CONTENTS_BASES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                      </select>
                    </div>
                    <label style={{ display: "flex", gap: 5, alignItems: "center", fontSize: 11.5 }}>
                      <input type="checkbox" data-testid="contents-base-inventory" checked={chosen.base_inventory} disabled={chosen.base === "offsite"}
                        onChange={(e) => save({ ...stored, base_inventory: e.target.checked })} />
                      Inventory in the base price{chosen.base === "offsite" ? " (always with off-site)" : ""}
                    </label>
                    <div style={st.meta}>Contents options (numbered in the order ticked):</div>
                    {CONTENTS_OPTIONS.map((o) => {
                      const n = chosen.options.indexOf(o.value) + 1;
                      const off = o.value === chosen.base || (o.value === "inventory" && chosen.base_inventory);
                      return (
                        <label key={o.value} style={{ display: "flex", gap: 5, alignItems: "center", fontSize: 11.5, opacity: off ? 0.45 : 1 }}>
                          <input type="checkbox" data-testid={`contents-opt-${o.value}`} checked={n > 0} disabled={off}
                            onChange={() => save(toggleContentsOption(stored, o.value))} />
                          {n > 0 ? `Option ${n}: ` : ""}{o.label}
                        </label>
                      );
                    })}
                    {property.contents_mapped && hasContents(property) && (
                      <div style={{ ...st.warn, fontSize: 11 }}>
                        Carried across from the old contents ticks. Check it is right.
                        <button style={{ ...btn(false), marginLeft: 6, padding: "1px 6px", fontSize: 10.5 }} data-testid="contents-confirm"
                          onClick={() => save(stored)}>Confirm</button>
                      </div>
                    )}
                  </>
                );
              })()}
              <div style={st.row}>
                <span style={st.meta}>Roof void decon:</span>
                <select style={{ ...st.selectEl, flex: 1 }} value={property.roof_void_mode} onChange={(e) => setProp("roof_void_mode", e.target.value)}>
                  {ROOF_VOID_MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
              </div>
            </>
          )}
        </div>

        {/* v7.0 item 5 — no private scroll trap: the section flows like every other one and the
            whole left bar is one continuous scroll, so nothing needs collapsing to be reached */}
        {/* v7.1 — live checks: identical to export.flags, colour-coded, click to focus */}
        <div style={st.section}>
          {sectionHead("checks", `Checks — ${liveErrors} error${liveErrors === 1 ? "" : "s"}, ${liveFlags.length - liveErrors} flag${liveFlags.length - liveErrors === 1 ? "" : "s"}`)}
          {!collapsed.checks && (
            liveFlags.length === 0
              ? <div style={{ ...st.meta, color: "#2e7d32" }}>No errors or flags — the export will be clean.</div>
              : liveFlags.map((f, i) => (
                <div key={`${f.code}-${i}`} onClick={() => focusFlag(f)} title={`${f.code}${f.room || f.floor ? " — click to focus" : ""}`}
                  style={{ ...st.meta, cursor: f.room || f.floor ? "pointer" : "default", padding: "5px 7px", borderRadius: 5,
                    background: f.severity === "ERROR" ? "#fdecec" : "#fff5dc",
                    borderLeft: `3px solid ${f.severity === "ERROR" ? "#c62828" : "#b7791f"}`, color: "#1b1e24", fontSize: 11 }}>
                  <span style={{ fontFamily: "ui-monospace, monospace", fontSize: 10, color: f.severity === "ERROR" ? "#c62828" : "#b7791f" }}>{f.severity} · {f.code}</span>
                  <div>{f.message.replace(/^(ERROR|FLAG) — /, "")}</div>
                </div>
              ))
          )}
        </div>

        <div style={st.section}>
          {sectionHead("qty", "5 · Quantities")}
          {!collapsed.qty && (
            <>
              {(() => {
                // Quantities span the WHOLE job (every floor), grouped under each floor's typed
                // label — that is what the quote is built from. Room names repeat across floors,
                // so the React key has to include the floor.
                const rows = roomRows().filter((r) => r.any || !r.isUnassigned);
                const renderRow = (r) => (
                  <div key={`${r.floorId || "none"}-${r.name}`} style={st.qRoom}>
                    <div style={{ fontWeight: 600, color: r.isUnassigned && r.any ? "#b7791f" : "#1b1e24" }}>
                      {r.name}{r.isUnassigned && r.any ? " ⚠" : ""}
                      {r.voidType && (
                        <span style={{ marginLeft: 4, fontSize: 9.5, padding: "1px 4px", borderRadius: 3, background: "#795548", color: "#fff" }}>
                          {voidBadge(r.voidType)}
                        </span>
                      )}
                      {r.chSet
                        ? <span style={st.meta}> CH {r.ch} m</span>
                        : <span style={{ ...st.meta, color: "#b7791f" }}> CH not set — using 2.4 ⚠</span>}
                    </div>
                    {(r.plumbIso || r.elecIso || r.boardIso) && (
                      <div style={{ ...st.meta, fontSize: 11 }}>
                        {[r.plumbIso && "Plumbing iso", r.elecIso && "Electrical iso", r.boardIso && "Circuit board iso"].filter(Boolean).join(" · ")}
                      </div>
                    )}
                    {CATS.map((c) => categoryLines(c, r).map((line, i) => (
                      <div key={`${c.id}-${i}`} style={{ ...st.qLine, color: line.danger ? "#c62828" : undefined, fontSize: line.sub ? 11 : st.qLine.fontSize, opacity: line.sub ? 0.75 : 1 }}>
                        <span style={{ ...st.swatch, background: line.danger ? "#c62828" : c.color }} />
                        <span style={{ flex: 1 }}>{line.label}</span>
                        <span style={st.num}>{line.text}</span>
                      </div>
                    )))}
                  </div>
                );
                if (floors.length <= 1) return rows.map(renderRow);
                const out = [];
                for (const f of floors) {
                  const fr = rows.filter((r) => r.floorId === f.id);
                  if (!fr.length) continue;
                  out.push(
                    <div key={`fh-${f.id}`} style={{ ...st.h, marginTop: 6, color: f.name?.trim() ? "#5b6270" : "#b7791f" }}>
                      {f.name?.trim() || "(UNLABELLED FLOOR ⚠)"}
                    </div>
                  );
                  out.push(...fr.map(renderRow));
                }
                const orphans = rows.filter((r) => !r.floorId);
                if (orphans.length) {
                  out.push(<div key="fh-none" style={{ ...st.h, marginTop: 6, color: "#b7791f" }}>UNASSIGNED</div>);
                  out.push(...orphans.map(renderRow));
                }
                return out;
              })()}
              {anyPropertyEntered && (
                <div style={st.qRoom}>
                  <div style={{ fontWeight: 600 }}>Property-wide</div>
                  {propertyTotals.decon_m2 > 0 && qline(`Roof void / cavity decon (${property.roof_void_mode === "all_surfaces" ? "all surfaces" : "visibly affected"})`, `${fmt(propertyTotals.decon_m2)} m²`, "#795548")}
                  {/* v6.0 — the NETTED figure is what gets priced, so it is what is shown here.
                      Seeing the raw sum instead would hide the very overlap this de-dups. */}
                  {insulationTotals.batts_m2 > 0 && qline(`Insulation removal (batts)${insulationTotals.overlap_netted ? " — netted" : ""}`, `${fmt(insulationTotals.batts_m2)} m²`, "#795548")}
                  {insulationTotals.blown_in_m2 > 0 && qline(`Insulation removal (blown-in)${insulationTotals.overlap_netted ? " — netted" : ""}`, `${fmt(insulationTotals.blown_in_m2)} m²`, "#795548")}
                  {insulationTotals.cross_type_overlap && (
                    <div style={{ ...st.qLine, color: "#c62828" }}>
                      <span style={{ ...st.swatch, background: "#c62828" }} />
                      <span style={{ flex: 1 }}>Batts and blown-in OVERLAP ⚠</span>
                      <span style={st.num}>split unreliable</span>
                    </div>
                  )}
                  {propertyTotals.floorProt > 0 && qline("Floor protection", `${fmt(propertyTotals.floorProt)} m²`, "#9E9E9E")}
                  {/* v7.0 item 8 — totals are DERIVED from placed markers (sum of rooms) */}
                  {equipTotals.totals.afd_count > 0 && qline("AFD (markers)", `${equipTotals.totals.afd_count} × ${property.afd_days || 0} days`)}
                  {equipTotals.totals.dehumidifier_count > 0 && qline("Dehumidifiers (markers)", `${equipTotals.totals.dehumidifier_count} × ${property.dehum_days || 0} days`)}
                  {equipTotals.totals.drymatic_boost_count > 0 && qline("Drymatic boost (markers)", `${equipTotals.totals.drymatic_boost_count} × ${property.drymatic_days || 0} days`)}
                  {(equipTotals.totals.heat_mats_m2 > 0 || equipTotals.heatUnset > 0) && (
                    <div style={{ ...st.qLine, color: equipTotals.heatUnset ? "#c62828" : undefined }}>
                      <span style={{ ...st.swatch, background: equipTotals.heatUnset ? "#c62828" : "#5b6270" }} />
                      <span style={{ flex: 1 }}>Heat mats{equipTotals.heatUnset ? ` — ${equipTotals.heatUnset} marker(s) NOT SET ⚠` : ""}</span>
                      <span style={st.num}>{fmt(equipTotals.totals.heat_mats_m2)} m²</span>
                    </div>
                  )}
                  {equipTotals.totals.split_ac_decon_insitu_count > 0 && qline("Split AC decon in-situ (markers)", equipTotals.totals.split_ac_decon_insitu_count)}
                  {equipTotals.totals.split_ac_decommission_count > 0 && qline("Split AC decommission (markers)", equipTotals.totals.split_ac_decommission_count)}
                  {equipTotals.totals.window_ac_count > 0 && qline("Window-type AC, contained in situ (no line)", equipTotals.totals.window_ac_count)}
                  {equipTotals.unassigned > 0 && (
                    <div style={{ ...st.qLine, color: "#c62828" }}>
                      <span style={{ ...st.swatch, background: "#c62828" }} />
                      <span style={{ flex: 1 }}>Markers with NO ROOM ⚠</span>
                      <span style={st.num}>{equipTotals.unassigned}</span>
                    </div>
                  )}
                  {parseFloat(property.air_mover_units) > 0 && qline("Air movers", `${property.air_mover_units} × ${property.air_mover_days || 0} days`)}
                  {parseFloat(property.dbkii_days) > 0 && qline("DBKII", `${property.dbkii_days} days`)}
                  {parseFloat(property.prv_areas) > 0 && qline("PRV areas (incl. outdoor control)", property.prv_areas)}
                  {parseFloat(property.ac_ducted_units) > 0 && qline("AC ducted decontamination", property.ac_ducted_units)}
                  {parseFloat(property.ac_duct_removal_rooms) > 0 && qline("AC duct removal (rooms)", property.ac_duct_removal_rooms)}
                  {contentsOf(property).base && qline("Contents base", CONTENTS_BASES.find((b) => b.value === contentsOf(property).base)?.label)}
                  {contentsOf(property).base_inventory && qline("Contents inventory", "in base")}
                  {contentsOf(property).options.map((o, i) => qline(`Contents option ${i + 1}`, CONTENTS_OPTIONS.find((x) => x.value === o)?.label))}
                  {wasteOf(property) && qline("Waste", WASTE_METHODS.find((w) => w.value === wasteOf(property))?.label)}
                  {property.asbestos_testing && qline("Asbestos testing", parseFloat(property.asbestos_tests) > 0 ? `${property.asbestos_tests} test(s)` : "count not set")}
                </div>
              )}
              {shapes.length === 0 && !anyPropertyEntered && <div style={st.meta}>Nothing marked up yet.</div>}
            </>
          )}
        </div>

        <div style={st.section}>
          {liveFlags.length > 0 && (
            <div style={{ ...st.meta, color: liveErrors ? "#c62828" : "#b7791f", fontSize: 11 }}>
              {liveErrors ? `${liveErrors} ERROR${liveErrors === 1 ? "" : "S"} will export with this job` : `${liveFlags.length} flag${liveFlags.length === 1 ? "" : "s"} will export with this job`} — see Checks above.
            </div>
          )}
          <button style={{ ...btn(false), background: "#2f6df6", borderColor: "#2f6df6", color: "#fff" }}
            onClick={fresh("exportQuantities")} disabled={!floors.some((f) => f.scale) || !shapes.length}
            title={!floors.some((f) => f.scale) ? "Calibrate at least one floor first" : !shapes.length ? "Nothing marked up yet" : "Download the quantities JSON"}>
            Download quantities JSON
          </button>
          {/* v7.8 item 4 (Jordan 18 Nov 2026) — Tier 1 client images carry no dimensions. Default off. */}
          <label style={{ ...st.meta, display: "flex", gap: 6, alignItems: "center", cursor: "pointer" }} title="Scope images without any dimension, length or area labels (Tier 1 client documents)">
            <input type="checkbox" checked={noDims} onChange={(e) => setNoDims(e.target.checked)} data-testid="no-dims" /> No dimensions (Tier 1)
          </label>
          {/* v7.11 (Jordan 14 Dec 2026, PA-2026-12-14-04) — the plan's own size and length labels are painted out */}
          {noDims && (
            <div style={{ display: "flex", flexDirection: "column", gap: 4, paddingLeft: 18 }} data-testid="erase-panel">
              <div style={st.row}>
                <button style={{ ...btn(false), flex: 1 }} onClick={runDimOcr} disabled={!img || ocrBusy} data-testid="find-dims"
                  title="Reads the plan image and boxes every size (2.91 m x 3.37 m) and wall length (2.82 m) so the export paints them out">
                  {ocrBusy ? "Reading…" : "Find dimension labels"}
                </button>
                <button style={{ ...btn(tool === "erase"), flex: 1 }} onClick={() => setTool(tool === "erase" ? "select" : "erase")} disabled={!img} data-testid="erase-tool"
                  title="Drag a box over any label to paint it out; click a box to remove it">
                  Eraser box
                </button>
              </div>
              <div style={{ ...st.meta, fontSize: 10.5 }}>
                {eraseBoxes.length
                  ? `${eraseBoxes.length} label box${eraseBoxes.length === 1 ? "" : "es"} on this floor (${eraseBoxes.filter((b) => b.src === "ocr").length} found, ${eraseBoxes.filter((b) => b.src !== "ocr").length} drawn), saved with the project.`
                  : "No label boxes on this floor yet: the plan's own sizes will still show."}
              </div>
              {ocrMsg && <div style={{ ...st.meta, fontSize: 10.5 }}>{ocrMsg}</div>}
            </div>
          )}
          {/* v6.0 — one image per floor; exports the floor currently on screen */}
          <button style={btn(false)} onClick={fresh("exportScopeImage")}
            disabled={!img || !shapes.some((s) => (s.floorId ?? activeFloor) === activeFloor)}
            title="Renders this floor's plan with every shape and a key, for a quote figure or ops handoff">
            Export scope image (PNG){floors.length > 1 && activeFloorRec?.name?.trim() ? ` — ${activeFloorRec.name.trim()}` : ""}
          </button>
          {/* v7.0 item 2 — one image per overlay + the combined; single-layer images don't
              blend where fills overlap, and each legend matches exactly what its image shows */}
          <button style={btn(false)} onClick={fresh("exportScopeImagesPerOverlay")}
            disabled={!img || (!shapes.some((s) => (s.floorId ?? activeFloor) === activeFloor) && !markers.some((m) => (m.floorId ?? activeFloor) === activeFloor))}
            title="Downloads one PNG per overlay used on this floor (own shapes + own legend), plus the combined image">
            Export scope images (per overlay)
          </button>
          <div style={st.row}>
            <button style={{ ...btn(false), flex: 1 }} onClick={fresh("exportProject")} disabled={!shapes.length && !rooms.length}>
              Save project (download)
            </button>
            <button style={{ ...btn(false), flex: 1 }} onClick={() => { setCopyMsg(""); setImportOpen(true); }}>
              Import project
            </button>
          </div>
          {reexportPicker("Open PROJECT.json → Export quantities")}
          <div style={st.meta}>Project JSON = markup backup (no image — you re-load the plan on import). Save it as [Job]_markup_PROJECT.json in the Drive job folder at the end of every session — this is the durable, cross-device record. Autosave (IndexedDB) is per-browser/per-device convenience only.</div>
          <div style={st.meta}>Quantities only — this tool never applies rates or pricing. Any pricing engine consumes the exported JSON.</div>
          <div style={{ ...st.meta, textAlign: "right" }}>{versionStamp}</div>
        </div>
      </div>

      <div ref={wrapRef} data-testid="canvas-wrap" data-tool={tool}
        style={{ ...st.canvasWrap, cursor: !img ? "default" : panning ? "grabbing" : (tool === "pan" || spaceHeld) ? "grab" : tool === "select" ? hover : "crosshair" }}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel}
        onContextMenu={(e) => { if (img) e.preventDefault(); }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); loadImageFile(e.dataTransfer.files[0]); }}>
        {!img && <div style={st.empty}>Paste (Ctrl+V) or drop a floor plan image here</div>}
        {img && (
          <div ref={innerRef} data-testid="plan-canvas" style={{ position: "absolute", left: pan.x, top: pan.y, width: img.w, height: img.h, transform: `scale(${zoom})`, transformOrigin: "0 0" }}>
            <img src={img.src} width={img.w} height={img.h} draggable={false} style={{ display: "block", userSelect: "none" }} alt="floor plan" />
            <svg width={img.w} height={img.h} viewBox={`0 0 ${img.w} ${img.h}`} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
              {/* only the ACTIVE floor's shapes — coordinates are in that floor's plan pixel space */}
              {shapes.filter((s) => (s.floorId ?? activeFloor) === activeFloor && !hiddenCats.has(s.cat) && !hiddenRooms.has(s.room)).map((s) => {
                const c = catById(s.cat);
                const isSel = selection.includes(I.sKey(s.id));
                const dim = isolate && activeRoom != null && s.room !== activeRoom;   // v7.1 isolate (cosmetic)
                return (
                  <g key={s.id} opacity={dim ? 0.15 : 1}>
                    {s.type === "rect" ? (
                      <rect x={s.x} y={s.y} width={s.w} height={s.h} transform={turnAttr(s)}
                        fill={c.color} fillOpacity={FILL_OPACITY}
                        stroke={c.color} strokeWidth={(isSel ? 2.5 : 1.2) / zoom} />
                    ) : s.type === "poly" ? (
                      <polygon points={ptsAttr(s.pts)} fill={c.color} fillOpacity={FILL_OPACITY}
                        stroke={c.color} strokeWidth={(isSel ? 2.5 : 1.2) / zoom} />
                    ) : (
                      <line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2}
                        stroke={c.color} strokeWidth={(isSel ? 5 : 3.5) / zoom} strokeLinecap="round"
                        strokeDasharray={s.skirtingOnly ? `${6 / zoom} ${4 / zoom}` : (s.cat === "containment" && CONTAIN_DASH[containMethodOf(s)]?.map((v) => v / zoom).join(" ")) || undefined} />
                    )}
                    {/* v7.5 item 3 — wall strip + cavity insulation: dashed white inner stroke */}
                    {s.type === "line" && wallInsulationOn(s) && (
                      <line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke="#fff" strokeWidth={1.3 / zoom}
                        strokeDasharray={`${4 / zoom} ${3 / zoom}`} style={{ pointerEvents: "none" }} />
                    )}
                    {scale && (
                      <text x={I.labelPoint(s).x}
                        y={I.labelPoint(s).y - (s.type === "line" ? 5 / zoom : 0)}
                        fontSize={labelFs} textAnchor="middle" fill="#111" stroke="#fff" strokeWidth={2.5 / zoom} paintOrder="stroke"
                        style={{ pointerEvents: "none", fontFamily: "ui-monospace, monospace" }}>
                        {shapeLabel(s)}
                      </text>
                    )}
                  </g>
                );
              })}
              {/* v8.2 — a teal dashed line between two faces marks the stretch whose cavity is counted once */}
              {!hiddenCats.has("wall_strip") && wallPairList.pairs.filter((p) => p.seg && (p.a.floorId ?? activeFloor) === activeFloor
                && !hiddenRooms.has(p.a.room) && !hiddenRooms.has(p.b.room)).map((p) => (
                <line key={`bb-${p.a.id}-${p.b.id}`} {...p.seg} stroke="#00897b" strokeWidth={5 / zoom} strokeOpacity={0.9}
                  strokeDasharray={`${9 / zoom} ${5 / zoom}`} style={{ pointerEvents: "none" }} data-testid="back-to-back" />
              ))}
              {/* v7.0 item 8 — equipment markers: FIXED SCREEN SIZE (÷zoom), white disc behind
                  so they stay readable over any fill colour, ring when selected */}
              {markers.filter((m) => (m.floorId ?? activeFloor) === activeFloor && !hiddenRooms.has(m.room)).map((m) => {
                const kind = markerKindById(m.kind); if (!kind) return null;
                const ms = markerSizePx(m);
                const isSel = selection.includes(I.mKey(m.id));
                const dim = isolate && activeRoom != null && m.room !== activeRoom;
                const mRoom = rooms.find((r) => r.id === m.room);
                return (
                  <g key={`mk-${m.id}`} opacity={dim ? 0.15 : 1}>
                    <title>{kind.label}{mRoom ? ` — ${mRoom.name}` : " — NO ROOM ⚠"}{kind.hasHeatMats ? ` · heat mats ${parseFloat(m.heatMatsM2) > 0 ? m.heatMatsM2 + " m²" : "NOT SET"}` : ""}</title>
                    <circle cx={m.x} cy={m.y} r={ms / 2 + 2 / zoom} fill="#fff" fillOpacity={0.72} stroke={isSel ? "#2f6df6" : "#333"} strokeWidth={(isSel ? 2.5 : 1) / zoom} />
                    <image href={kind.icon} x={m.x - ms / 2} y={m.y - ms / 2} width={ms} height={ms} style={{ pointerEvents: "none" }} />
                  </g>
                );
              })}
              {(noDims || tool === "erase") && [...eraseBoxes, ...(eraseDraft ? [eraseDraft] : [])].map((b, i) => (
                <rect key={`er-${i}`} x={b.x} y={b.y} width={b.w} height={b.h} fill="#ff1744" fillOpacity={0.18}
                  stroke="#d50000" strokeWidth={1.5 / zoom} strokeDasharray={`${5 / zoom} ${3 / zoom}`} style={{ pointerEvents: "none" }} />
              ))}
              {calLine && (
                <g>
                  <line x1={calLine.x1} y1={calLine.y1} x2={calLine.x2} y2={calLine.y2} stroke="#2f6df6" strokeWidth={2.5 / zoom} strokeDasharray={`${8 / zoom} ${5 / zoom}`} />
                  <text x={(calLine.x1 + calLine.x2) / 2} y={(calLine.y1 + calLine.y2) / 2 - 6 / zoom} fontSize={labelFs} textAnchor="middle"
                    fill="#2f6df6" stroke="#fff" strokeWidth={2.5 / zoom} paintOrder="stroke" style={{ fontFamily: "ui-monospace, monospace" }}>
                    CAL {scale ? `${fmt(calPx * scale)} m` : `${Math.round(calPx)} px`}
                  </text>
                </g>
              )}
              {measure && scale && tool === "measure" && (
                <g>
                  <line x1={measure.x1} y1={measure.y1} x2={measure.x2} y2={measure.y2} stroke="#111" strokeWidth={2 / zoom} strokeDasharray={`${5 / zoom} ${4 / zoom}`} />
                  <text x={(measure.x1 + measure.x2) / 2} y={(measure.y1 + measure.y2) / 2 - 6 / zoom} fontSize={labelFs} textAnchor="middle"
                    fill="#111" stroke="#fff" strokeWidth={2.5 / zoom} paintOrder="stroke" style={{ fontFamily: "ui-monospace, monospace" }}>
                    {fmt(measLen * scale)} m
                  </text>
                </g>
              )}
              {/* v8.0 — the selection, above every shape and marker so it is never covered */}
              <g style={{ pointerEvents: "none" }} data-testid="selection-overlay">
                {shapes.filter((s) => selection.includes(I.sKey(s.id)) && liveShape(s)).map((s) => s.type === "rect"
                  ? <rect key={`so-${s.id}`} x={s.x} y={s.y} width={s.w} height={s.h} transform={turnAttr(s)} fill="none" stroke="#2f6df6" strokeWidth={1.5 / zoom} />
                  : s.type === "poly" ? <polygon key={`so-${s.id}`} points={ptsAttr(s.pts)} fill="none" stroke="#2f6df6" strokeWidth={1.5 / zoom} />
                  : <line key={`so-${s.id}`} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke="#2f6df6" strokeWidth={1.5 / zoom} />)}
                {sel && liveShape(sel) && I.handlesOf(sel, zoom).map((h) => h.id === "rot"
                  ? <g key={h.id}>
                      <line x1={h.sx} y1={h.sy} x2={h.x} y2={h.y} stroke="#2f6df6" strokeWidth={1.5 / zoom} />
                      <circle data-handle="rot" cx={h.x} cy={h.y} r={5 / zoom} fill="#fff" stroke="#2f6df6" strokeWidth={1.5 / zoom} />
                    </g>
                  : sel.type === "rect"
                  ? <rect key={h.id} transform={I.rotOf(sel) ? `rotate(${I.rotOf(sel)} ${h.x} ${h.y})` : undefined} data-handle={h.id} x={h.x - 4 / zoom} y={h.y - 4 / zoom} width={8 / zoom} height={8 / zoom} fill="#fff" stroke="#2f6df6" strokeWidth={1.5 / zoom} />
                  : <circle key={h.id} data-handle={h.id} cx={h.x} cy={h.y} r={5 / zoom} fill="#fff" stroke="#2f6df6" strokeWidth={1.5 / zoom} />)}
                {polyDraft && (() => {   // v8.0 — the outline so far, the edge to the pointer, and the first point to click to close
                  const dp = polyDraft.shape.pts, col = polyDraft.ok ? (catById(polyDraft.shape.cat)?.color || "#2f6df6") : "#9aa1ab";
                  return (
                    <g data-testid="poly-draft">
                      <polyline points={ptsAttr([...dp, polyDraft.at])} fill="none" stroke={col} strokeWidth={2 / zoom} strokeDasharray={polyDraft.ok ? undefined : `${4 / zoom} ${3 / zoom}`} />
                      {dp.map((q, i) => <circle key={i} cx={q.x} cy={q.y} r={(i === 0 && polyDraft.closing ? 7 : 4) / zoom} fill={i === 0 && polyDraft.closing ? col : "#fff"} stroke={col} strokeWidth={1.5 / zoom} />)}
                    </g>
                  );
                })()}
                {[...guides, ...(polyDraft?.guides || [])].map((gd, i) => "x" in gd
                  ? <line key={`g-${i}`} x1={gd.x} y1={0} x2={gd.x} y2={img.h} stroke="#e6007a" strokeWidth={1 / zoom} />
                  : <line key={`g-${i}`} x1={0} y1={gd.y} x2={img.w} y2={gd.y} stroke="#e6007a" strokeWidth={1 / zoom} />)}
                {marquee && <rect x={marquee.x0} y={marquee.y0} width={marquee.x1 - marquee.x0} height={marquee.y1 - marquee.y0}
                  fill="#2f6df6" fillOpacity={0.08} stroke="#2f6df6" strokeWidth={1 / zoom} />}
              </g>
            </svg>
          </div>
        )}
        {img && (
          <div style={st.toolbar} data-testid="canvas-toolbar" onPointerDown={(e) => e.stopPropagation()}>
            <button style={tbtn(tool === "select")} onClick={() => { setTool("select"); setDrawLock(false); }} title="Select (S)" aria-label="Select" data-testid="tool-select">
              <svg width="16" height="16" viewBox="0 0 16 16"><path d="M3.5 2 12.5 7.4 8.4 8.6 6.6 13Z" fill="currentColor" /></svg>
            </button>
            <button style={tbtn(tool === "pan")} onClick={() => setTool("pan")} title="Pan (P, or hold Space)" aria-label="Pan" data-testid="tool-pan">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M8 2v12M2 8h12M8 2 6.2 3.8M8 2l1.8 1.8M8 14l-1.8-1.8M8 14l1.8-1.8M2 8l1.8-1.8M2 8l1.8 1.8M14 8l-1.8-1.8M14 8l-1.8 1.8" /></svg>
            </button>
            <span style={st.tsep} />
            <button style={tbtn(areaMode === "rect")} onClick={() => setAreaMode("rect")} title="Draw by dragging: a rectangle or one line" aria-label="Drag to draw" data-testid="mode-rect">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="2.5" y="4" width="11" height="8" /></svg>
            </button>
            <button style={tbtn(areaMode === "poly")} onClick={() => setAreaMode("poly")} title="Draw point by point: a many-sided area, or wall after wall" aria-label="Point by point" data-testid="mode-poly">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"><path d="M3 12.5 2.5 6 7 2.5l6 2.5.5 6-5 2.5Z" /></svg>
            </button>
            <span style={st.tsep} />
            <button style={tbtn(false, !history.past.length)} onClick={undo} disabled={!history.past.length} title="Undo (Ctrl+Z)" aria-label="Undo" data-testid="undo">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5.5 3 2.5 6l3 3M2.5 6h7a3.5 3.5 0 0 1 0 7H7" /></svg>
            </button>
            <button style={tbtn(false, !history.future.length)} onClick={redo} disabled={!history.future.length} title="Redo (Ctrl+Y)" aria-label="Redo" data-testid="redo">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M10.5 3l3 3-3 3M13.5 6h-7a3.5 3.5 0 0 0 0 7H9" /></svg>
            </button>
          </div>
        )}
        {img && (
          <div style={{ ...st.zoomBadge, display: "flex", gap: 6, alignItems: "center", padding: "4px 6px", cursor: "default" }} onPointerDown={(e) => e.stopPropagation()}>
            <button style={{ ...btn(false), padding: "2px 8px" }} onClick={() => zoomAbout(zoom / 1.25)} title="Zoom out">−</button>
            <span style={{ minWidth: 42, textAlign: "center" }}>{Math.round(zoom * 100)}%</span>
            <button style={{ ...btn(false), padding: "2px 8px" }} onClick={() => zoomAbout(zoom * 1.25)} title="Zoom in">+</button>
            <button style={{ ...btn(false), padding: "2px 8px" }} onClick={() => fitView(img.w, img.h)} title="Fit the whole plan">Fit</button>
            <button style={{ ...btn(false), padding: "2px 8px" }} onClick={() => zoomAbout(1)} title="Actual plan pixels">100%</button>
          </div>
        )}
      </div>
      {modals}
    </div>
  );
}

// ---------- styles ----------
const st = {
  app: { display: "flex", height: "100vh", background: "#f4f6f8", color: "#1b1e24", fontFamily: "'Segoe UI', system-ui, sans-serif", fontSize: 13 },
  panel: { width: 340, minWidth: 340, display: "flex", flexDirection: "column", gap: 10, padding: 12, background: "#ffffff", borderRight: "1px solid #d9dde3", overflow: "auto" },
  brand: { fontSize: 11, letterSpacing: "0.18em", color: "#5b6270", fontWeight: 700 },
  section: { display: "flex", flexDirection: "column", gap: 6, paddingTop: 8, borderTop: "1px solid #d9dde3" },
  h: { fontSize: 11, letterSpacing: "0.12em", color: "#5b6270", fontWeight: 700 },
  // v7.1 — fields sit LIGHTER than the panel with a visible border; focus ring comes from
  // GLOBAL_CSS. (v7.0 fields were #f4f6f8 on #ffffff with a #d9dde3 border: near-invisible.)
  input: { background: "#ffffff", border: "1px solid #b8bfca", color: "#1b1e24", borderRadius: 6, padding: "7px 9px", fontSize: 13 },
  selectEl: { background: "#ffffff", border: "1px solid #b8bfca", color: "#1b1e24", borderRadius: 6, padding: "6px", fontSize: 13 },
  row: { display: "flex", gap: 6, alignItems: "center" },
  meta: { fontSize: 11.5, color: "#5b6270", lineHeight: 1.45 },
  warn: { fontSize: 12, color: "#b7791f", background: "#fff5dc", border: "1px solid #e5c97a", borderRadius: 6, padding: "8px 10px" },
  drop: { border: "1.5px dashed #b8bfca", borderRadius: 8, padding: "22px 12px", textAlign: "center", color: "#5b6270", cursor: "pointer", fontSize: 12.5 },
  chips: { display: "flex", flexWrap: "wrap", gap: 5 },
  swatch: { width: 12, height: 12, borderRadius: 2, display: "inline-block", flexShrink: 0 },
  roomRow: { display: "flex", gap: 6, alignItems: "center", background: "#f4f6f8", border: "1px solid #d9dde3", borderRadius: 6, padding: "6px 8px", cursor: "pointer" },
  chInput: { width: 40, background: "#ffffff", border: "1px solid #b8bfca", color: "#1b1e24", borderRadius: 4, padding: "2px 4px", fontSize: 12, textAlign: "right" },
  selBox: { background: "#f4f6f8", border: "1px solid #d9dde3", borderRadius: 6, padding: 8, display: "flex", flexDirection: "column", gap: 6 },
  qRoom: { display: "flex", flexDirection: "column", gap: 3, padding: "6px 0" },
  qLine: { display: "flex", gap: 7, alignItems: "center", fontSize: 12.5 },
  num: { fontFamily: "ui-monospace, Menlo, monospace", fontSize: 12 },
  canvasWrap: { flex: 1, position: "relative", overflow: "hidden", background: "#101216", touchAction: "none", userSelect: "none" },
  toolbar: { position: "absolute", top: 10, left: 12, display: "flex", gap: 2, alignItems: "center", background: "#ffffff", border: "1px solid #d9dde3", borderRadius: 8, padding: 3, boxShadow: "0 1px 4px #0003", cursor: "default" },
  tsep: { width: 1, height: 18, background: "#d9dde3", margin: "0 3px" },
  empty: { position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", color: "#4a4f59", fontSize: 15 },
  zoomBadge: { position: "absolute", bottom: 10, right: 12, background: "#ffffffe6", border: "1px solid #d9dde3", borderRadius: 6, padding: "4px 10px", fontSize: 11.5, color: "#5b6270" },
  overlay: { position: "fixed", inset: 0, background: "#000a", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50 },
  modal: { width: "min(680px, 92vw)", background: "#ffffff", border: "1px solid #d9dde3", borderRadius: 10, padding: 14, display: "flex", flexDirection: "column", gap: 8 },
  ta: { width: "100%", height: 220, background: "#f4f6f8", border: "1px solid #b8bfca", color: "#1b1e24", borderRadius: 6, padding: 8, fontSize: 11, fontFamily: "ui-monospace, Menlo, monospace", resize: "vertical", boxSizing: "border-box" },
};
// v7.1 — one global rule set instead of per-input handlers: a visible focus ring on every
// field and legible placeholders. Injected once via <style> inside `modals`.
const GLOBAL_CSS = `
  input:focus, select:focus, textarea:focus { outline: none !important; border-color: #6ea8fe !important; box-shadow: 0 0 0 2px rgba(110,168,254,.28); }
  input::placeholder, textarea::placeholder { color: #7a8390; opacity: 1; }
  input[type=checkbox] { accent-color: #2f6df6; width: 14px; height: 14px; }
`;
const btn = (active) => ({
  background: active ? "#2f6df6" : "#f4f6f8", color: active ? "#fff" : "#1b1e24",
  border: `1px solid ${active ? "#2f6df6" : "#d9dde3"}`, borderRadius: 6,
  padding: "7px 10px", fontSize: 12.5, cursor: "pointer",
});
// `locked` (v8.0): the tool was double-clicked and stays on until Esc; shown as a solid ring
const chip = (c, active, locked = false) => ({
  display: "flex", alignItems: "center", gap: 6,
  background: active ? "#e6eefc" : "#f4f6f8", color: "#1b1e24",
  border: `1px solid ${active ? c.color : "#d9dde3"}`, borderRadius: 6,
  boxShadow: active && locked ? `0 0 0 2px ${c.color}` : "none",
  padding: "6px 8px", fontSize: 12, cursor: "pointer",
});
const tbtn = (active, disabled = false) => ({
  width: 30, height: 28, display: "flex", alignItems: "center", justifyContent: "center", padding: 0,
  background: active ? "#2f6df6" : "transparent", color: active ? "#fff" : "#1b1e24", opacity: disabled ? 0.3 : 1,
  border: "none", borderRadius: 6, cursor: disabled ? "default" : "pointer",
});
