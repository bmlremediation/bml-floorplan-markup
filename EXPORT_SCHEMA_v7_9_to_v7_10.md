# Export schema diff — markup app v7.9 → v7.10 (Jordan 14 Dec 2026, BMLJ00879)

**One flag code removed. Keys added, removed, renamed or re-typed: none. No quantity changes. `markup_convention` is
UNCHANGED** (`BML v7.0 — MULTI-FLOOR; C2 NETTED; INSULATION DE-DUPLICATED; EQUIPMENT MARKERS; FLOOR COVERINGS`).
`source` reads `bml-floorplan-markup v7.10`; a `v7_10_model` string describes the change.

| Code | Severity | Change |
|---|---|---|
| `C2_SURFACE_OVER_STRIPPED` | FLAG | REMOVED. It fired when a room's C2 surface was more than 6x its stripped area ("possible whole-room over-read"). The code is retired and never reused. |

**Why:** Jordan, job chat BMLJ00879, 14 Dec 2026 17:36: "This is a completely useless check. I don't think it's ever
done anything except warn me about things that I already expected. It should be removed from the engine or gates." It
fired on the intended scope (a whole-room Condition 2 clean with a local strip) and skipped rooms with no strip at all,
the extreme it claimed to detect (floor plan skill backlog, BMLJ00726).

**Still in place:** `C2_NET_NOT_POSITIVE` (ERROR), `C2_FULL_STRIP_SIGNATURE` (FLAG) and `C2_NO_CEILING_HEIGHT` (ERROR).

**Engine readiness:** no engine script reads `C2_SURFACE_OVER_STRIPPED` (`quantify_quote.py`,
`markup_export_check.py`, `rulings_sheet.py` and `assign_quantify.py` carry no mention of it). An export made by v7.9
or earlier may still carry the flag; it is advisory and is ignored (`bml-floorplan-quantify-quote`, engine v7.98).
