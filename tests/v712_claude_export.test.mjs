// v7.12: window.bmlClaude, the export action Claude calls (CO 15 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { makeClaudeApi, pickFloors } from "../src/claudeApi.js";

const FLOORS = [{ id: "f1", name: "L1", hasMarkup: true }, { id: "f2", name: "L2", hasMarkup: true }, { id: "f3", name: "Spare", hasMarkup: false }];
const data = (s, n = 70000) => Uint8Array.from({ length: n }, (_, i) => (i * 7 + s.length) % 256);
const job = (over = {}) => ({ id: "1", floors: FLOORS, projectText: () => "P", quantitiesText: () => "Q",
  renderFloor: async (fid, { noDims }) => [{ name: `J_Scope_${fid}_ALL${noDims ? "_nodims" : ""}.png`, overlay: "ALL", blob: new Blob([data(fid)]) }], ...over });

test("every marked-up floor comes back, and the slices rebuild to the listed sha256", async () => {
  const api = makeClaudeApi({ version: "v", getJob: () => job() });
  const m = await api.exportScope();
  assert.deepEqual(m.map((x) => x.floor), ["L1", "L2"]);
  for (const x of m) {
    let b = ""; for (let o = 0; o < x.b64len; o += 9999) b += api.readPart(x.name, o, 9999);
    const bytes = Buffer.from(b, "base64");
    assert.equal(bytes.length, x.bytes);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), x.sha256);
  }
});
test("no open job is an error, not an empty list", async () => {
  const api = makeClaudeApi({ version: "v", getJob: () => null });
  await assert.rejects(api.exportScope(), /open a job first/);
  await assert.rejects(api.exportProject(), /open a job first/);
  await assert.rejects(api.exportQuantities(), /open a job first/);
});
test("floors by name or id; unknown, empty and same-named floors are refused", () => {
  assert.deepEqual(pickFloors(FLOORS, ["L2", "f2"]).map((f) => f.id), ["f2"]);
  assert.throws(() => pickFloors(FLOORS, ["L9"]), /no floor is called/);
  assert.throws(() => pickFloors(FLOORS, ["Spare"]), /nothing is marked up/);
  assert.throws(() => pickFloors([FLOORS[0], { ...FLOORS[1], name: "L1" }], ["L1"]), /more than one floor/);
  assert.throws(() => pickFloors([FLOORS[2]], "all"), /nothing is marked up/);
});
test("two floors that share a filename keep both images", async () => {
  const api = makeClaudeApi({ version: "v", getJob: () => job({ renderFloor: async (fid) => [{ name: "J_Scope_Floor_ALL.png", overlay: "ALL", blob: new Blob([data(fid)]) }] }) });
  assert.deepEqual((await api.exportScope()).map((x) => x.name), ["J_Scope_Floor_ALL.png", "J_Scope_Floor_ALL_f2.png"]);
});
test("both sets are held together; another job or clear() drops them", async () => {
  let id = "1"; const api = makeClaudeApi({ version: "v", getJob: () => job({ id }) });
  await api.exportScope(); await api.exportScope({ noDims: true });
  assert.ok(api.readPart("J_Scope_f1_ALL.png") && api.readPart("J_Scope_f1_ALL_nodims.png"));
  id = "2"; await api.exportScope();
  assert.throws(() => api.readPart("J_Scope_f1_ALL_nodims.png"), /run exportScope first/);
  api.clear(); assert.throws(() => api.readPart("J_Scope_f1_ALL.png"), /run exportScope first/);
});
