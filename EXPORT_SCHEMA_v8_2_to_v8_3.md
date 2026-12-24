# Export schema v8.2 to v8.3

Contents options, waste handling and one-surface Condition 2 cleans. `markup_convention` unchanged.

| Field | Change | Meaning |
|---|---|---|
| `property.contents` | new | `{base, base_inventory, options}`. `base`: `""`, `customer`, `onsite_location`, `onsite_container`, `offsite`, `none`. `options`: `onsite_location`, `onsite_container`, `offsite`, `inventory`, in the order ticked. |
| `property.contents_packout`, `contents_inventory`, `contents_storage` | derived | Kept for older readers; worked out from `property.contents`. |
| `property.waste_method` | new | `skip`, `trailer`, `van` or `null`. |
| `property.skip_bin` | changed | True only when `waste_method` is `skip`. |
| `rooms[].condition2.shapes[].surfaces` | new, only when set | `ceiling` or `floor`: that one surface, counted once with no walls. Only strip off a counted surface is deducted. |
| `rooms[].condition2.height_groups[]` | new variant | For a one-surface group: `surfaces` set, `height` null, `walls_m2` 0. |
| flags `CONTENTS_CONFIRM_MAPPING`, `WASTE_METHOD_NOT_SET` | new | Both non-blocking. |

**Off-site storage always carries an inventory:** an off-site base exports `base_inventory: true` whatever the
file says, and an off-site option includes it.

**Saved jobs:** old ticks are mapped across on load (off-site storage to an off-site base; pack-out or on-site
storage to an on-site location base; inventory "included" to inventory in the base, "optional" to an option;
the Skip bin tick to `skip`). No existing quantity changes.

**Engine readiness:** `quantify_quote.py` v8.45 reads `contents` and `waste_method`, prices the trailer and the
van, and stops on off-site storage with no inventory. An older engine reads only the derived keys and does not
price a trailer or a van.
