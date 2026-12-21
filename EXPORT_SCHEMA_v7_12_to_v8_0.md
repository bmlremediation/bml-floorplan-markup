# Export schema diff: markup app v7.12 → v8.0

**No key added, removed, renamed or re-typed. No quantity changes. `markup_convention` is unchanged. The PROJECT file
is still `version: 7` and the stored job record has the same fields.** Only `source` moves, to
`bml-floorplan-markup v8.0`. Engine readiness: nothing to change; `check_markup_app.py` PASS on this branch.

v8.0 changes how shapes are drawn and edited on the canvas (select, multi-select, move, resize, snap, copy, undo and
redo, scroll and zoom), modelled on Google Slides. A shape is still a `rect` `{x, y, w, h}` or a `line`
`{x1, y1, x2, y2}` and a marker is still `{x, y}`; nothing is rotated, grouped or given a new field.

`window.bmlClaude` is unchanged.
