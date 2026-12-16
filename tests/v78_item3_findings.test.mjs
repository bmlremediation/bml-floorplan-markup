// v7.8 item 3 — assessment findings (Jordan 9 Oct 2026): exported as findings[], NEVER equipment.
import { test } from "node:test";
import assert from "node:assert/strict";
import { project } from "./fixtures.mjs";
import { exportFromProject } from "./harness.mjs";
import { FINDING_KINDS, MARKER_KINDS } from "../src/quantities.js";

const KINDS = ["finding_moisture", "finding_fungal_room_air", "finding_fungal_cavity", "finding_fungal_surface", "finding_thermal"];
const withFindings = () => {
  const j = project();
  const r = j.room("Bedroom 1");
  j.rect("condition2", r, 0, 0, 3, 3);
  KINDS.forEach((kind, i) => j.p.markers.push({ id: 100 + i, kind, room: r, floorId: "f1", x: 10 * i, y: 20 }));
  j.p.markers.push({ id: 200, kind: "afd", room: r, floorId: "f1", x: 5, y: 5 });
  return j;
};

test("five distinct kinds, none of them an equipment kind", () => {
  assert.deepEqual(FINDING_KINDS.map((k) => k.id).slice(0, 5), KINDS);   // v7.11 adds two more after these
  assert.ok(!MARKER_KINDS.some((k) => KINDS.includes(k.id)));
});

test("findings[] carries {kind, room, floor, x, y}", () => {
  const e = exportFromProject(withFindings().p);
  assert.equal(e.findings.length, 5);
  assert.deepEqual(e.findings[1], { kind: "finding_fungal_room_air", room: "Bedroom 1", floor: "G", x: 10, y: 20 });
});

test("never counted in equipment totals", () => {
  const e = exportFromProject(withFindings().p);
  const room = e.rooms[0];
  assert.equal(room.afd_count, 1);
  assert.equal(e.property.afd_count, 1);
  const counts = Object.entries(e.property).filter(([k]) => k.endsWith("_count")).reduce((a, [, v]) => a + v, 0);
  assert.equal(counts, 1, "only the AFD counts");
  assert.ok(!e.flags.some((f) => f.code === "UNASSIGNED_MARKERS"));
});

test("a finding with no room raises FINDING_NO_ROOM (FLAG); an old job exports findings: []", () => {
  const j = withFindings(); j.p.markers[0].room = null;
  const f = exportFromProject(j.p).flags.find((x) => x.code === "FINDING_NO_ROOM");
  assert.equal(f.severity, "FLAG");
  const old = project(); old.rect("condition2", old.room("A"), 0, 0, 2, 2);
  assert.deepEqual(exportFromProject(old.p).findings, []);
});
