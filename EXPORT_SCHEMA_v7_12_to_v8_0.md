# Export schema diff: markup app v7.12 → v8.0

**Quantities export: no key added, removed, renamed or re-typed, and no quantity changes for any existing job.
`markup_convention` is unchanged. Only `source` moves, to `bml-floorplan-markup v8.0`.**

**PROJECT file: one optional new field, `rot`, on a `rect` shape** (number, degrees clockwise about the rect's own
centre, `0 < rot < 360`). `{x, y, w, h}` is the box BEFORE the turn. A rect that was never turned has no `rot` key, so
every existing PROJECT file is unchanged and the file is still `version: 7`.

**Engine readiness: one change needed before a job with a turned shape is priced.** Anything that reads rect POSITIONS
from the PROJECT file must honour `rot`. Today that is `markup_geometry.py` (`_box`, `foreign_ceiling_strip`), which
treats every rect as upright; with a turned ceiling strip or Condition 2 zone its overlap area would be wrong. Lengths,
areas and every figure in the quantities export are already correct for turned shapes. `check_markup_app.py` PASS on
this branch.

v8.0 changes how shapes are drawn and edited on the canvas (select, multi-select, move, resize, snap, copy, undo and
redo, scroll and zoom), modelled on Google Slides. A shape is still a `rect` `{x, y, w, h}` or a `line`
`{x1, y1, x2, y2}` and a marker is still `{x, y}`. A rect can be turned with the round handle above it; nothing is
grouped.

`window.bmlClaude` is unchanged.
