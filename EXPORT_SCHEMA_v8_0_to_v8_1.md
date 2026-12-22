# Export schema v8.0 to v8.1

One new value, nothing removed, renamed or re-typed; `markup_convention` unchanged.

| Field | Values | Meaning |
|---|---|---|
| `rooms[].containment_barriers[].method` (and `shapes[].containMethod` in the PROJECT file) | `"zip_wall"` \| `"no_zip"` \| `"tape_seal"` | `no_zip` is a containment wall with no zip door, drawn and measured like a zip wall. |

**Engine readiness:** the engine must learn `no_zip` before this version goes live. An engine older than that
reads it as a zip wall. A job with no such wall exports exactly as before apart from the version in `source`.
