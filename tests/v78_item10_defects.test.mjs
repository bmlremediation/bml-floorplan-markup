// v7.8 item 10 — (a) void rooms: circuit board isolation, (b) a name with brackets, (c) iso tick with count 0.
import { test } from "node:test";
import assert from "node:assert/strict";
import { project } from "./fixtures.mjs";
import { exportFromProject } from "./harness.mjs";

test("(a) a void room exports circuit_board_isolation; an ordinary room can never carry it", () => {
  const j = project();
  const v = j.room("Roof Void", "1.8", { void_type: "roof_void", boardIso: true });
  const s = j.room("Subfloor", "0.9", { void_type: "subfloor", boardIso: true });
  const o = j.room("Kitchen", "2.4", { boardIso: true });
  for (const r of [v, s, o]) j.rect("condition2", r, 0, 0, 2, 2);
  const e = exportFromProject(j.p);
  const by = Object.fromEntries(e.rooms.map((r) => [r.name, r.circuit_board_isolation]));
  assert.deepEqual(by, { "Roof Void": true, Subfloor: true, Kitchen: false });
});

test("(a) a void room saved with the per-fitting tick is flagged, never silently cleared", () => {
  const j = project(); const v = j.room("Roof Void", "1.8", { void_type: "roof_void", elecIso: true, elecFittings: "3" });
  j.rect("condition2", v, 0, 0, 2, 2);
  const e = exportFromProject(j.p);
  assert.equal(e.rooms[0].electrical_iso, true);
  assert.equal(e.flags.find((f) => f.code === "VOID_ROOM_FITTING_ISO").severity, "FLAG");
});

test("(b) a room name with brackets exports exactly as typed, through a PROJECT round trip", () => {
  const j = project();
  for (const n of ["Living Room (N)", "Kitchen / Dining (S)", "Bed 1 (NE) (ensuite)"]) j.rect("condition2", j.room(n), 0, 0, 2, 2);
  const e = exportFromProject(JSON.parse(JSON.stringify(j.p)));
  assert.deepEqual(e.rooms.map((r) => r.name), ["Living Room (N)", "Kitchen / Dining (S)", "Bed 1 (NE) (ensuite)"]);
  assert.ok(!e.flags.some((f) => f.code === "ROOM_NAME_UNCLOSED_BRACKET"));
});

test("(b) a name stored cut ('Living Room (N', BMLJ00831) is flagged live", () => {
  const j = project(); j.rect("condition2", j.room("Living Room (N"), 0, 0, 2, 2);
  const f = exportFromProject(j.p).flags.find((x) => x.code === "ROOM_NAME_UNCLOSED_BRACKET");
  assert.equal(f.severity, "FLAG");
  assert.equal(f.room, "Living Room (N");
});

test("(c) an iso tick with count 0 raises ISO_COUNT_MISSING (ERROR), one per tick", () => {
  const j = project();
  const a = j.room("Bathroom", "2.4", { elecIso: true, plumbIso: true, elecFittings: "", plumbFixtures: "0" });
  const b = j.room("Laundry", "2.4", { elecIso: true, plumbIso: true, elecFittings: "2", plumbFixtures: "1" });
  j.rect("condition2", a, 0, 0, 2, 2); j.rect("condition2", b, 0, 0, 2, 2);
  const fl = exportFromProject(j.p).flags.filter((f) => f.code === "ISO_COUNT_MISSING");
  assert.equal(fl.length, 2);
  assert.ok(fl.every((f) => f.severity === "ERROR" && f.room === "Bathroom"));
});
