# Export schema diff: markup app v7.11 → v7.12

**No key added, removed, renamed or re-typed. No quantity changes. `markup_convention` is unchanged.** Only `source`
moves, to `bml-floorplan-markup v7.12`.

**New page action, `window.bmlClaude`** (Claude's route to the exports, with no click and no Save dialog):

| Call | Returns |
|---|---|
| `await bmlClaude.exportScope({ floors: "all", noDims: false })` | One row per image: `name, floor, overlay, noDims, bytes, sha256, b64len`. `floors` also takes a list of floor names or ids. Same images and filenames as "Export scope images (per overlay)", for every floor, without changing the floor on screen. |
| `bmlClaude.readPart(name, offset, length)` | A slice of that image as base64. |
| `await bmlClaude.exportProject()`, `await bmlClaude.exportQuantities()` | The same text as the two export buttons. |
| `bmlClaude.clear()` | Frees the images held in memory. |

It works on the open job only ("open a job first"), never shows an alert, and writes nothing. A floor with markup but
no plan image stops the export and is named.
