// v7.9 items 15a and 15b (BMLJ00849 capture): "Visibly affected only" void decon, and contingent strips on a wall.
import { test } from "node:test";
import assert from "node:assert/strict";
import { project } from "./fixtures.mjs";
import { exportFromProject, stateFromProject } from "./harness.mjs";
import { makeQuantities } from "../src/quantities.js";

const codes = (e) => e.flags.map((f) => f.code);

function voidJob(mode, affected) {
  const j = project({ property: { roof_void_mode: mode } });
  const v = j.room("Roof Void", "1.8", { void_type: "roof_void", ...(affected != null ? { affected_m2: affected } : {}) });
  j.rect("roof_void_decon", v, 0, 0, 10, 10);   // 100 m² drawn
  return j;
}
const voidRoom = (e) => e.rooms.find((r) => r.name === "Roof Void");

test("15a: all_surfaces exports the drawn area, basis drawn, no new flag", () => {
  const e = exportFromProject(voidJob("all_surfaces", "30").p);
  const r = voidRoom(e);
  assert.equal(r.decon_m2, 100);
  assert.equal(r.decon_drawn_m2, 100);
  assert.equal(r.decon_mode, "all_surfaces");
  assert.equal(r.void_decon.decon_basis, "drawn");
  assert.ok(!codes(e).includes("VOID_AFFECTED_NOT_SET"));
});

test("15a: visibly_affected with a typed area prices the typed area, drawn rides along", () => {
  const e = exportFromProject(voidJob("visibly_affected", "18.5").p);
  const r = voidRoom(e);
  assert.equal(r.decon_m2, 18.5);
  assert.equal(r.decon_drawn_m2, 100);
  assert.equal(r.void_decon.decon_basis, "visibly_affected_entered");
  assert.match(r.void_decon.working, /visibly affected 18\.5 m² entered/);
  assert.ok(!codes(e).includes("VOID_AFFECTED_NOT_SET"));
});

test("15a: visibly_affected with nothing typed exports the drawn area AND flags it", () => {
  const e = exportFromProject(voidJob("visibly_affected").p);
  assert.equal(voidRoom(e).decon_m2, 100);
  const f = e.flags.find((x) => x.code === "VOID_AFFECTED_NOT_SET");
  assert.ok(f && f.severity === "FLAG" && f.room === "Roof Void");
});

test("15a: typed area larger than the drawn void is exported as typed, with a flag", () => {
  const e = exportFromProject(voidJob("visibly_affected", "120").p);
  assert.equal(voidRoom(e).decon_m2, 120);
  assert.ok(codes(e).includes("VOID_AFFECTED_EXCEEDS_DRAWN"));
});

test("15a: insulation stays the drawn area in visibly_affected mode", () => {
  const j = project({ property: { roof_void_mode: "visibly_affected" } });
  const v = j.room("Roof Void", "1.8", { void_type: "roof_void", affected_m2: "20" });
  j.rect("roof_void_decon", v, 0, 0, 10, 10, { insulation: true, insulationType: "batts" });
  const e = exportFromProject(j.p);
  assert.equal(voidRoom(e).insulation_batts_m2, 100);
  assert.equal(e.property.insulation_removal.batts_m2, 100);
});

test("15a: the scope legend prints the visibly affected area, not the drawn void", () => {
  const j = voidJob("visibly_affected", "18.5");
  const q = makeQuantities(stateFromProject(j.p));
  const leg = q.scopeLegendEntries("f1", j.p.shapes).find((x) => x.label.startsWith("Roof void"));
  assert.match(leg.text, /18[.,]50 m² visibly affected/);
  const k = voidJob("visibly_affected");
  const q2 = makeQuantities(stateFromProject(k.p));
  assert.match(q2.scopeLegendEntries("f1", k.p.shapes).find((x) => x.label.startsWith("Roof void")).text, /not set/);
});

function contJob(extra) {
  const j = project();
  const r = j.room("Bed 1", "2.7");
  j.rect("contingent", r, 0, 0, 0.1, 4, extra);
  return j;
}

test("15b: a thin contingent strip NOT ticked keeps its plan area and is flagged", () => {
  const e = exportFromProject(contJob().p);
  const r = e.rooms.find((x) => x.name === "Bed 1");
  assert.equal(r.contingent_m2, 0.4);
  assert.ok(codes(e).includes("CONTINGENT_THIN_NOT_WALL"));
});

test("15b: ticked On wall it exports long side x ceiling height", () => {
  const e = exportFromProject(contJob({ onWall: true }).p);
  const r = e.rooms.find((x) => x.name === "Bed 1");
  assert.equal(r.contingent_m2, 10.8);                       // 4 m x 2.7 m
  assert.deepEqual(r.contingent.shapes[0], { w: 0.1, l: 4, m2: 10.8, wall: true, h: 2.7 });
  assert.equal(r.contingent.working, "(4×2.7 wall) = 10.8 m²");
  assert.ok(!codes(e).includes("CONTINGENT_THIN_NOT_WALL"));
});

test("15b: a wide contingent rect is never flagged (a carpet or ceiling patch is plan area)", () => {
  const j = project(); const r = j.room("Lounge");
  j.rect("contingent", r, 0, 0, 3, 4);
  const e = exportFromProject(j.p);
  assert.equal(e.rooms[0].contingent_m2, 12);
  assert.ok(!codes(e).includes("CONTINGENT_THIN_NOT_WALL"));
});
