# Export schema diff — markup app v7.10 → v7.11 (Jordan rulings 11 to 16 Dec 2026)

**Additive only. No key removed, renamed or re-typed. No quantity changes. `markup_convention` is UNCHANGED**
(`BML v7.0 — MULTI-FLOOR; C2 NETTED; INSULATION DE-DUPLICATED; EQUIPMENT MARKERS; FLOOR COVERINGS`).
`source` reads `bml-floorplan-markup v7.11`; a `v7_11_model` string describes the change.

| Change | Where | Notes |
|---|---|---|
| Two finding kinds | `findings[].kind` | `finding_water_damage` (Visible water damage), `finding_mould_growth` (Visible mould growth). Never equipment, never counted, never priced (request 10 Dec 2026, ruled 11 Dec, PA-2026-12-11-06). |
| Both-faces wall pairing | `rooms[].wall_strip.lines[].both_faces_pair`, `.cavity_owner` | Only on a paired line. The two faces of one wall, each drawn in its own room, share a pair id; the owner room counts the open frame once for DC01 (PA-2026-12-12-05; engine v8.02 `quantify_quote.py` v7.19 reads it). |
| `CEILING_HEIGHT_NOT_SET` | flag, ERROR | A room with markup whose ceiling height is blank, 0 or not a number (the maths uses 2.4 m). C2 rooms keep `C2_NO_CEILING_HEIGHT`. The ceiling height box no longer saves 0 or less (BMLJ00867, 10 Dec 2026: a master bedroom saved as 0 after being 2.4). |
| `WALL_PAIR_INCOMPLETE` | flag, ERROR | A pair id on other than exactly two lines. |
| `WALL_PAIR_NO_OWNER` | flag, FLAG | Neither face is the owner; the engine takes the first in export order. |

**Behavioural, no schema change (PA-2026-12-14-04):** Tier 1 no-dimension images paint out the plan's own size
and length labels ("2.91 m x 3.37 m", "2.82 m"). "Find dimension labels" reads the plan by text recognition
(tesseract.js, loaded on first use from the jsDelivr CDN) in five passes, upright and turned both ways; the
boxes it finds and any drawn with the "Eraser box" tool are saved on the floor (`floors[].eraseBoxes` in the
PROJECT file) and painted in the surrounding colour only when "No dimensions (Tier 1)" is ticked. Test on
BMLJ00861's plan, 16 Dec 2026: 18 of 21 labels found, the other 3 added by hand.
