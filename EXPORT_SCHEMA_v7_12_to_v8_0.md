# Export schema diff: markup app v7.12 → v8.0

**Quantities export: no key added, removed, renamed or re-typed, and no quantity changes for any existing job.
`markup_convention` is unchanged. Only `source` moves, to `bml-floorplan-markup v8.0`.**

**PROJECT file: one optional new field, `rot`, on a `rect` shape** (number, degrees clockwise about the rect's own
centre, `0 < rot < 360`). `{x, y, w, h}` is the box BEFORE the turn. A rect that was never turned has no `rot` key, so
every existing PROJECT file is unchanged and the file is still `version: 7`.

**PROJECT file: one new shape type, `poly`** (an area drawn point by point): `{type: "poly", pts: [{x, y}, ...], cat,
room, floorId, ...}` with the same per-category fields a `rect` carries (`floorCov`, `cabH`, `insulation`, `c2H`,
`onWall`, ...). It has no `x, y, w, h`. Present only when someone draws one.

**Quantities export: one optional key, `sides`,** on a per-shape row (`floor_strip.shapes[]`, `condition2.shapes[]`,
`cabinetry.shapes[]`, `contingent.shapes[]`, void and roof `shapes[]`) when that shape is many-sided. Its `m2` is the
real area; its `w` and `l` are the box it fits in, so `w × l` is NOT its area. Working strings show
`(5-sided 22.93 m²)` in place of `(w×l)`. Every total is computed from the real outline. A rect's row is unchanged.

**Engine readiness: one change needed before a job with a turned or many-sided shape is priced.** Anything that reads rect POSITIONS
from the PROJECT file must honour `rot`. Today that is `markup_geometry.py` (`_box`, `foreign_ceiling_strip`), which
treats every rect as upright and skips any shape that is not a `rect`; with a turned or many-sided ceiling strip or
Condition 2 zone its overlap area would be wrong. `scope_edit_log.py` matches shapes on `x, y, w, h` and would see a
many-sided shape at the origin. Lengths,
areas and every figure in the quantities export are already correct for turned shapes. `check_markup_app.py` PASS on
this branch.

v8.0 changes how shapes are drawn and edited on the canvas (select, multi-select, move, resize, snap, copy, undo and
redo, scroll and zoom), modelled on Google Slides. A shape is still a `rect` `{x, y, w, h}` or a `line`
`{x1, y1, x2, y2}` and a marker is still `{x, y}`. A rect can be turned with the round handle above it, and an area can be drawn point by
point as a many-sided shape; nothing is grouped.

`window.bmlClaude` is unchanged.
