// v8.3 (Jordan 24 Dec 2026) — contents base and numbered options, waste method, and a Condition 2
// shape that is one surface only. Invented geometry only.
import test from "node:test";
import assert from "node:assert/strict";
import { project } from "./fixtures.mjs";
import { exportFromProject } from "./harness.mjs";
import { contentsOf, contentsStored, setContentsBase, toggleContentsOption, migrateProperty } from "../src/quantities.js";

const exp = (property = {}, build) => {
  const j = project({ property: { ch: false, ...property } });
  const k = j.room("Lounge");
  if (build) build(j, k); else j.rect("condition2", k, 0, 0, 3, 3);
  return exportFromProject(j.p);
};
const codes = (e) => e.flags.map((f) => f.code);

test("base removed by customer, option 1 on-site pack-out, option 2 off-site with inventory", () => {
  let c = contentsStored({});
  c = setContentsBase(c, "customer");
  c = toggleContentsOption(c, "onsite_location");
  c = toggleContentsOption(c, "offsite");
  const e = exp({ contents: c });
  assert.deepEqual(e.property.contents, { base: "customer", base_inventory: false, options: ["onsite_location", "offsite"] });
  assert.equal(e.property.contents_packout, false);
  assert.equal(e.property.contents_storage, "none");
  assert.equal(e.property.contents_inventory, "optional");
});

test("off-site base always carries the inventory, even from a hand-edited file", () => {
  const e = exp({ contents: { base: "offsite", base_inventory: false, options: ["inventory", "offsite"] } });
  assert.deepEqual(e.property.contents, { base: "offsite", base_inventory: true, options: [] });
  assert.equal(e.property.contents_inventory, "included");
  assert.equal(e.property.contents_storage, "offsite");
});

test("leaving off-site gives back Jordan's own inventory tick; the base leaves the options", () => {
  let c = setContentsBase({ base: "", base_inventory: false, options: ["onsite_container"] }, "offsite");
  assert.equal(contentsOf({ contents: c }).base_inventory, true);
  c = setContentsBase(c, "onsite_container");
  assert.deepEqual(contentsOf({ contents: c }), { base: "onsite_container", base_inventory: false, options: [] });
});

test("a job saved with the old ticks is mapped across and flagged until confirmed", () => {
  const e = exp({ contents_packout: true, contents_inventory: "optional", contents_storage: "offsite", skip_bin: true });
  assert.deepEqual(e.property.contents, { base: "offsite", base_inventory: true, options: [] });
  assert.equal(e.property.waste_method, "skip");
  assert.equal(e.property.skip_bin, true);
  assert.ok(codes(e).includes("CONTENTS_CONFIRM_MAPPING"));
  assert.ok(!codes(exp({})).includes("CONTENTS_CONFIRM_MAPPING"));
  assert.equal(migrateProperty({ contents: { base: "customer" }, contents_mapped: false }).contents_mapped, false);
});

test("waste: each method exports; strip with none set is flagged", () => {
  const strip = (j, k) => j.line("wall_strip", k, 0, 0, 3, 0);
  for (const m of ["skip", "trailer", "van"]) {
    const e = exp({ waste_method: m }, strip);
    assert.equal(e.property.waste_method, m);
    assert.equal(e.property.skip_bin, m === "skip");
    assert.ok(!codes(e).includes("WASTE_METHOD_NOT_SET"));
  }
  assert.ok(codes(exp({}, strip)).includes("WASTE_METHOD_NOT_SET"));
  assert.ok(!codes(exp({})).includes("WASTE_METHOD_NOT_SET"));
});

test("ceiling only: the soffit's area once, no walls, no height needed", () => {
  const e = exp({}, (j) => {
    const s = j.room("Soffit", "");
    j.rect("condition2", s, 0, 0, 9.85, 0.59, { c2Surfaces: "ceiling" });
  });
  const r = e.rooms.find((x) => x.name === "Soffit");
  assert.equal(r.condition2_net_m2, 5.81);
  assert.equal(r.condition2.shapes[0].surfaces, "ceiling");
  assert.match(r.condition2.working, /ceiling only/);
  assert.ok(!codes(e).includes("C2_NO_CEILING_HEIGHT"));
  assert.ok(!codes(e).includes("CEILING_HEIGHT_NOT_SET"));
});

test("floor only: a wall strip in the room is not taken off a surface that is not counted", () => {
  const e = exp({}, (j, k) => {
    j.rect("condition2", k, 0, 0, 3, 3, { c2Surfaces: "floor" });
    j.line("wall_strip", k, 0, 0, 3, 0);
  });
  const r = e.rooms[0];
  assert.equal(r.condition2_net_m2, 9);
  assert.equal(r.condition2.deductions.wall_strip, 0);
});

test("a shape with no Surfaces choice keeps the whole-room figure and keys", () => {
  const r = exp().rooms[0];
  assert.equal(r.condition2_net_m2, 46.8);
  assert.ok(!("surfaces" in r.condition2.shapes[0]));
});
