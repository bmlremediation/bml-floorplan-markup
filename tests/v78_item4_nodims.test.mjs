// v7.8 item 4 — Tier 1 no-dimensions overlay export (Jordan 18 Nov 2026, "No-dims export in app v7.8").
import { test } from "node:test";
import assert from "node:assert/strict";
import { project } from "./fixtures.mjs";
import { stateFromProject } from "./harness.mjs";
import { makeQuantities, MARKER_KINDS } from "../src/quantities.js";

const setup = () => {
  const j = project();
  const r = j.room("Kitchen");
  j.rect("condition2", r, 0, 0, 3, 3);
  j.rect("floor_strip", r, 0, 0, 1, 1, { floorCov: "tiles" });
  j.rect("cabinetry", r, 0, 0, 2, 0.6, { cabH: "0.9" });
  j.line("wall_strip", r, 0, 0, 2, 0, { insulationRemoval: true });
  j.line("containment", r, 3, 0, 3, 1);
  j.p.markers.push({ id: 90, kind: "drymatic_boost", room: r, floorId: "f1", x: 1, y: 1, heatMatsM2: "4" });
  const st = stateFromProject(j.p);
  return { Q: makeQuantities(st), shapes: st.shapes, markers: st.markers };
};
const DIM = /m²|m2|\bLm\b|\d\s*m\b|×\s*\d/;

test("default (off): the legend carries the quantities, as before", () => {
  const { Q, shapes } = setup();
  const txt = Q.scopeLegendEntries("f1", shapes).map((e) => e.text).join(" | ");
  assert.match(txt, /m² net/);
  assert.match(txt, /Lm/);
});

test("no dimensions: no dimension, length or area anywhere in the legend; counts stay", () => {
  const { Q, shapes, markers } = setup();
  const ents = Q.scopeLegendEntries("f1", shapes, { noDims: true });
  for (const e of ents) assert.ok(!DIM.test(e.text), `${e.label}: ${e.text}`);
  assert.equal(ents.find((e) => e.label === "Containment set-up").text, "1 ×");
  const mk = Q.markerLegendEntries(markers, MARKER_KINDS, { noDims: true });
  assert.equal(mk[0].text, "1 ×", "heat mats m² is left out");
  assert.match(Q.markerLegendEntries(markers, MARKER_KINDS)[0].text, /heat mats/);
});
