// v7.9 item 16 (BMLJ00849 capture): the open editor must not save over a record written directly to the store.
import { test, before } from "node:test";
import assert from "node:assert/strict";

// Minimal in-memory IndexedDB: open / objectStore get / put with async callbacks, enough for db.js.
function fakeIDB() {
  const stores = { jobs: new Map(), images: new Map() };
  const req = (fn) => { const r = {}; queueMicrotask(() => { try { r.result = fn(); r.onsuccess && r.onsuccess(); } catch (e) { r.error = e; r.onerror && r.onerror(); } }); return r; };
  const db = {
    objectStoreNames: { contains: () => true },
    transaction: (name) => ({ objectStore: () => ({
      get: (k) => req(() => structuredClone(stores[name].get(k))),
      put: (v) => req(() => { stores[name].set(v.id, structuredClone(v)); return v.id; }),
    }) }),
  };
  return { open: () => { const r = {}; queueMicrotask(() => { r.result = db; r.onsuccess(); }); return r; }, stores };
}

let db, idb;
before(async () => { idb = fakeIDB(); globalThis.indexedDB = idb; db = await import("../src/db.js"); });

test("a new job (no stored record) is written", async () => {
  const r = await db.putJobIfUnchanged({ id: "1", savedAt: "A" }, null);
  assert.equal(r.ok, true);
  assert.equal(idb.stores.jobs.get("1").savedAt, "A");
});

test("the editor's own next save goes through (savedAt matches what it last wrote)", async () => {
  const r = await db.putJobIfUnchanged({ id: "1", savedAt: "B", rooms: ["editor"] }, "A");
  assert.equal(r.ok, true);
  assert.equal(idb.stores.jobs.get("1").savedAt, "B");
});

test("a direct store write since then is NOT overwritten by the editor", async () => {
  await db.putJob({ id: "1", savedAt: "DIRECT", rooms: ["imported"] });
  const r = await db.putJobIfUnchanged({ id: "1", savedAt: "C", rooms: ["stale editor"] }, "B");
  assert.equal(r.ok, false);
  assert.equal(r.storedSavedAt, "DIRECT");
  assert.deepEqual(idb.stores.jobs.get("1").rooms, ["imported"]);
});
