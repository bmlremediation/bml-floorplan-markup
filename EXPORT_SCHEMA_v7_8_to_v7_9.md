# Export schema diff — markup app v7.8 → v7.9 (BMLJ00849 capture items 15 and 16; Jordan go-ahead 4 Dec 2026)

**Added keys only. Removed / renamed / re-typed: none. `markup_convention` is UNCHANGED**
(`BML v7.0 — MULTI-FLOOR; C2 NETTED; INSULATION DE-DUPLICATED; EQUIPMENT MARKERS; FLOOR COVERINGS`). `source` reads
`bml-floorplan-markup v7.9`; a `v7_9_model` string describes the change. Checked by a key-path walk of the same
synthetic job (a void room, a thin and a wide contingent rect, C2, a wall strip) through the v7.8 (`master`) and v7.9
`quantities.js`: REMOVED [], RETYPED [], priced figures identical with the default `all_surfaces` mode and no tick;
the only other difference is the new `CONTINGENT_THIN_NOT_WALL` flag.

| Path | Type | Meaning | Source |
|---|---|---|---|
| `rooms[].decon_mode`, `rooms[].void_decon.decon_mode` | `"none"` \| `"all_surfaces"` \| `"visibly_affected"` | Void rooms only: `property.roof_void_mode` at export. | item 15 |
| `rooms[].decon_drawn_m2`, `rooms[].void_decon.decon_drawn_m2` | number | Void rooms only: the drawn void decon area (the old `decon_m2` figure). | item 15 |
| `rooms[].void_decon.decon_basis` | `"drawn"` \| `"visibly_affected_entered"` | What `decon_m2` is. | item 15 |
| `rooms[].decon_m2` (meaning widened, type unchanged) | number | In `visibly_affected` mode with an area typed on the void room ("Affected m²"), `decon_m2` IS that typed area: the priced figure. Otherwise unchanged (the drawn area). Insulation stays the drawn area. | item 15: "roof_void_mode 'visibly_affected' still exports the full drawn area (111.92 m2) and the scope image prints it" |
| `rooms[].contingent.shapes[].wall`, `.h` | `true`, number | Present only on a contingent rect ticked "On wall (full height)": its `m2` (and `contingent_m2`) is the long side × the room ceiling height `h`, not the plan area. | item 15: "contingent wall strips drawn as thin rects export as plan area (0.88 m2) not wall area"; skill rule "thin contingent strips on a wall are full height" |

**New flag codes** (no existing code redefined):

| Code | Severity | When |
|---|---|---|
| `VOID_AFFECTED_NOT_SET` | FLAG | `visibly_affected` mode, a void room with decon drawn, no affected area typed: the whole drawn area is exported. |
| `VOID_AFFECTED_EXCEEDS_DRAWN` | FLAG | The typed affected area is larger than the drawn void. Exported as typed. |
| `CONTINGENT_THIN_NOT_WALL` | FLAG | A contingent rect under 300 mm wide that is not ticked "On wall". Never ticked by the app: a wall is the assessor's call. |

**Scope image:** in `visibly_affected` mode the roof-void legend prints the typed area ("… m² visibly affected"), or
"visibly affected area not set ⚠"; the quantities panel shows the typed area with the drawn void beneath it.

**No schema change (item 16):** the editor keeps the `savedAt` of the record it loaded or last wrote, and every save
reads the stored record and writes in ONE IndexedDB transaction only if that `savedAt` still matches
(`db.putJobIfUnchanged`). A direct store write since then (a job chat's import) is never overwritten: the save
status reads "NOT SAVED — job changed elsewhere; reopen it" and an alert says so once. Importing a PROJECT file into
the open job is the user's own overwrite and still saves.

**Engine readiness:** `quantify_quote.py` prices void rooms from `decon_m2` already (so a typed area prices with no
engine change) and from engine v7.73 names the basis on the line (`visibly affected, typed … of … m2 drawn`);
`markup_export_check.py` reads the new flags; the contingent figure stays an unpriced variation trigger.
