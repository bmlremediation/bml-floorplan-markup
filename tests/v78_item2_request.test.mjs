// v7.8 item 2 — "Request a change" (Jordan 27 Nov 2026): Send downloads markup_request_YYYY-MM-DD_HHMM.md
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildChangeRequest, brisbaneStamp } from "../src/appTools.js";

const now = new Date("2026-11-27T04:05:00Z");   // 14:05 in Brisbane (UTC+10, no daylight saving)

test("Brisbane time stamp, no daylight saving", () => {
  assert.deepEqual(brisbaneStamp(now), { date: "2026-11-27", time: "14:05", file: "2026-11-27_1405" });
  assert.equal(brisbaneStamp(new Date("2026-11-27T15:30:00Z")).file, "2026-11-28_0130");
});

test("file name, line 1 stamp, heading, text verbatim, context", () => {
  const text = "Fix: the S key\n  should keep my selection (exactly as typed) — thanks";
  const { filename, content } = buildChangeRequest({ text, appVersion: "v7.8", jobName: "TEST 1", floor: "G",
    room: "Living Room (N)", selection: "shape id 12 (Containment set-up)", now });
  assert.equal(filename, "markup_request_2026-11-27_1405.md");
  const lines = content.split("\n");
  assert.equal(lines[0], "<!-- Generated: 2026-11-27 14:05 Australia/Brisbane -->");
  assert.match(lines[1], /^# /);
  assert.ok(content.includes(`\n${text}\n`), "text verbatim");
  for (const s of ["v7.8", "TEST 1", "Active floor: G", "Active room: Living Room (N)", "shape id 12"]) assert.ok(content.includes(s), s);
});

test("context placeholders when nothing is open or selected", () => {
  const { content } = buildChangeRequest({ text: "x", appVersion: "v7.8", now });
  assert.match(content, /Selected: \(nothing selected\)/);
  assert.match(content, /Active room: \(none\)/);
});
