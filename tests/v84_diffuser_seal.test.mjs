// v8.4 (Jordan 24 Dec 2026) — a ducted AC diffuser seal is its own containment method. Invented geometry only.
import test from "node:test";
import assert from "node:assert/strict";
import { project } from "./fixtures.mjs";
import { exportFromProject } from "./harness.mjs";

test("a diffuser seal exports its own method and counts as one barrier", () => {
  const j = project({ property: { ch: false } });
  const k = j.room("Lounge");
  j.line("containment", k, 0, 0, 0.4, 0, { containMethod: "diffuser_seal" });
  j.line("containment", k, 0, 1, 0, 1.9, { containMethod: "tape_seal" });
  const r = exportFromProject(j.p).rooms[0];
  assert.deepEqual(r.containment_barriers.map((b) => b.method), ["diffuser_seal", "tape_seal"]);
  assert.equal(r.containment_count, 2);
});
