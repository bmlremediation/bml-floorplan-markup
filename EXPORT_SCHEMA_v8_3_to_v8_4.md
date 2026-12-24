# Export schema v8.3 to v8.4

`rooms[].containment_barriers[].method` has a new value, `diffuser_seal`: a ducted AC diffuser taped shut.
`markup_convention` unchanged. Existing lines keep their method, so no saved job changes price.

**Engine readiness:** `quantify_quote.py` v8.46 prices it at the diffuser tape seal rate. An older engine
reads it as a zip wall, so the engine is updated first.
