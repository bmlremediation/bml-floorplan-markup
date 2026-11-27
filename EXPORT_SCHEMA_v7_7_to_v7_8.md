# Export schema diff — markup app v7.7 → v7.8 (Jordan rulings 9 Oct to 27 Nov 2026)

**Added keys only. Removed / renamed / re-typed: none. `markup_convention` is UNCHANGED**
(`BML v7.0 — MULTI-FLOOR; C2 NETTED; INSULATION DE-DUPLICATED; EQUIPMENT MARKERS; FLOOR COVERINGS`), because every
change is additive. `source` reads `bml-floorplan-markup v7.8`; a `v7_8_model` string describes the change.
Checked by a key-path walk of the same synthetic job through the v7.7 (`master`) and v7.8 `quantities.js`:
REMOVED [], RETYPED [], priced figures identical.

| Path | Type | Meaning | Ruling |
|---|---|---|---|
| `findings` (top level) | array of `{kind, room, floor, x, y}` | Assessment-findings markers. `kind` ∈ `finding_moisture`, `finding_fungal_room_air`, `finding_fungal_cavity`, `finding_fungal_surface`, `finding_thermal`; `room` = room name (null if unassigned); `floor` = typed floor label; `x`, `y` = plan px on that floor. **Never equipment, never counted in any `*_count`, never priced.** `[]` when none. | Jordan 9 Oct 2026: "icon for elevated material moisture ... icons for elevated fungal samples (room air, cavity, surface) icon for thermal anomaly"; "Export + check" |
| `rooms[].void_type` | new value `"subfloor"` | Subfloor void room (badge SUBFLOOR). Same explicit route as the roof void; never inferred from a name. | Jordan 18 Nov 2026 |
| `rooms[].containment_barriers[].method` | `"zip_wall"` \| `"tape_seal"` | Per barrier. A tape seal is a door taped shut airtight that is not a thoroughfare (no zip wall); priced by the engine at its tape-seal key (code CONT7). Absent on older exports = zip wall. `containment_count` and `length_m` unchanged. | Jordan 11 Oct 2026 (BMLJ00781); 18 Nov 2026 |
| `rooms[].window_ac_count`, `property.window_ac_count` | number | Window-type AC markers (per room where markers exist; property total always). A disused window unit is contained in situ under containment: no cost, no line. Not folded into `ac_split_units`. | Jordan 6 Nov 2026 (BMLJ00559) |
| `rooms[].floor_covering_label` | string \| null | The selected option's full label beside `floor_covering_detail` (e.g. `carpet_direct_stuck` → "Carpet/lino — direct stuck"). `floor_covering_type`, which the engine prices from, is unchanged. | Jordan 23 Nov 2026 (BMLJ00856): "that is an app export issue that needs to be fixed" |
| `rooms[].floor_strip` | `{shapes: [{w, l, m2, floor_covering_detail, floor_covering_label}]}` \| null | Each floor-strip shape with its value and label; null when the room has no floor strip. | as above |
| `rooms[].circuit_board_isolation` | bool | Void rooms only (always false on an ordinary room): one circuit board isolation, priced at `electrical_isolation_each.roof_void_circuit_board_isolation`. Void rooms no longer offer the per-fitting EL / EF tick (shown only to untick a legacy one). | BMLJ00830/00831: "The app should route void rooms to the board-isolation key, or not offer per-fitting iso there" |

**New flag codes** (structured `{code, severity, message, room?, floor?}`; no existing code redefined):

| Code | Severity | When |
|---|---|---|
| `ISO_COUNT_MISSING` | ERROR | An EL or PL tick with its count (EF / PF) at 0 or blank: one flag per tick. The engine hard-errors on it (quantify v7.09 sentinel); now it shows live before export. |
| `VOID_ROOM_FITTING_ISO` | FLAG | A void room saved with the per-fitting EL tick: still exported, never silently cleared. |
| `FINDING_NO_ROOM` | FLAG | A findings marker with no room. |
| `ROOM_NAME_UNCLOSED_BRACKET` | FLAG | A room name with an unclosed "(". BMLJ00831's "Living Room (N" was stored cut in the job record (its PROJECT file held the same text); the export copies names verbatim (test `v78_item10_defects`). Add room on Enter now reads the input's own value. |

**No schema change:** S / P keys, the "Request a change" file (`markup_request_YYYY-MM-DD_HHMM.md`), the "No
dimensions (Tier 1)" scope-image option (legend without dimension, length or area; files end `_nodims.png`), and the
contents inventory starting off on a new job (already `false` in `DEFAULT_PROPERTY`; locked by test).

**Engine readiness (engine working copy `C:\BML\engine-work`, quantify v7.67; reads v7.7 AND v7.8 exports, so the engine
can go live before this merge):**
- `quantify_quote.py`: accepts `void_type: "subfloor"`; the subfloor air-mover CONFIRM keys off it (room name only as a
  fallback when no room carries the type); prices tape seals at `containment_tape_seal_each` and lists every CONT7 set-up
  with its method; prices one `roof_void_circuit_board_isolation` line per job from `circuit_board_isolation`; emits no
  line for `window_ac_count` (scope of works: contained in situ); names the floor covering label in the scope of works.
  A v7.5 real-job export prices identically on v7.66 and v7.67.
- `markup_export_check.py` X6: `findings` vs the report (`--report`), WARN only; an export with no `findings` key is INFO.
- `rulings_sheet.py`: the window-type AC row reads `window_ac_count` first, else the quote / report as before.
- `00_Engine/check_markup_app.py` v1_2: PASS on this branch, with three v7.8 fixtures (tape seal and board isolation
  priced through quantify).

**Tests:** `tests/v78_item1_keys` … `tests/v78_item10_defects` (10 files). `npm test`, `npm run build` pass; the
BMLJ00685 garage regression guard (local fixture) reproduces 20.82 / 22.03 / 94.51 / 49.23.
