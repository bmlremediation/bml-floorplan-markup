# Export schema v8.1 to v8.2

Back-to-back walls are found from the drawing instead of being paired by hand. `markup_convention` unchanged.

| Field | Change | Meaning |
|---|---|---|
| `rooms[].wall_cavity_paired_m2` | new in the export | m² of this room's wall strip that shares a cavity with another strip. Present only where the room has such a wall. |
| `rooms[].wall_cavity_both_faces_m2` | new in the export | m² of open frame this room counts once (shared length x the lower strip height). |
| `rooms[].wall_cavity_pairs` | new, audit only | `[{with_room, shared_m, frame_m2, found}]`; `found` is `"from the drawing"` or `"by hand"`. |
| `rooms[].wall_insulation_removal_m2` | changed where both faces are ticked | The shared area is counted once, in the room that counts the cavity. |
| `rooms[].wall_insulation_shared_m2` | new | m² flagged in this room but counted in the other; the insulation-flagged lines sum to this much more. |
| `rooms[].wall_strip.lines[].both_faces_pair`, `cavity_owner` | removed | Replaced by the room keys above. |
| flags `WALL_PAIR_INCOMPLETE`, `WALL_PAIR_NO_OWNER` | retired | Codes are not reused. |

**Rule** (`src/wallPairs.js`): two wall-strip lines on one floor, within 8° of parallel, no more than 0.25 m
apart, alongside each other for at least 0.2 m, neither skirting-only. Two lines in the same room must also be at
least 0.04 m apart. A stretch of a face is paired once. The room with the bigger face counts the cavity.

**PROJECT file:** `shapes[].noPair` (ids this line was unticked against) and `shapes[].ownsCavityWith` (ids where
this line's room was chosen to count the cavity). An old `bothFacesPair` still counts.

**Engine readiness:** the engine has read both room keys since v7.19. An engine older than v8.40 prices shared
insulation correctly but adds a confirm that the lines and the room figure differ.
