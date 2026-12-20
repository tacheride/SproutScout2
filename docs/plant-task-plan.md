# Plant schedules before placement

P5A is implemented for gardens with a local profile. The library and new map
placements use Growing plan by default. Use basic dates switches to the original
placement workflow. Existing plantings keep their original rules until the gardener
opens Planting details, selects Review growing plan and applies the changes.

## Implementation notes

- The preview uses the garden's timezone, selected season, hardiness zone and
  last spring frost. Changing the reference calendar zone on the plant detail
  page only changes that reference. Changes stay in memory until placement.
- The date controls move linked steps one week at a time. Expand a step to set a
  specific date. An explicit date stays fixed until Use suggestion is selected.
  Undo change reverses the last draft edit. Saved changes use garden history.
- Bed preparation is shared across the same area and ISO planting week starting
  Monday. The earliest requested prep date wins. The reminder stays with the
  bed if another planting in that week still needs it.
- Check plants starts two weeks after outdoor planting and repeats every 14 days
  until first harvest or the planned end. It prompts inspection, not automatic
  watering. Tomato support prompts use the botanical name. Additional crop-specific
  feeding and thinning schedules require supporting crop data.
- Maturity is estimated from outdoor sowing or transplanting. The picking window
  includes the first day and 13 more days. Where maturity is unknown, enter a
  harvest date or an explicit removal date. No harvest is inferred from removal.
  A succession uses relative harvest dates, so fixed harvest or end overrides
  must be reset before creating rounds.
- Plan settings are stored with the planting. SQLite migration 0003 adds one
  nullable JSON text column. Older records have no settings. The app still uses
  IndexedDB locally and Phase 4 synchronization remains separate.

## Design and acceptance criteria

## What the gardener sees

Open a plant in the library to see **Growing plan** before choosing a bed.
Suggest a supported method and let the gardener choose between direct sowing,
starting indoors, planting purchased starts and setting perennials where applicable.
Ask only for missing decisions that affect dates. Previewing a plant creates no tasks.

Show each step's recommended window, planned date, reason and edit control.
Use the same calculations for the preview, placement, Tasks and Calendar.
Mark dates as personal, crop-based, zone-based or estimated. Show a specific
next action when evidence is missing. Keep the preview available without spacing.

| Step                              | When it applies                 | Behavior                                                                                                                                                                                       |
| --------------------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Start indoors                     | Seed-grown transplants          | Show the sowing window and planned date. Skip for purchased starts.                                                                                                                            |
| Prepare bed                       | Outdoor planting                | Offer one shared reminder per bed and planting week. Default to a week before planting, clearly labeled as adjustable.                                                                         |
| Harden off                        | Transplants needing acclimation | Show the existing seven-day lead-in. Allow already hardened starts to skip it.                                                                                                                 |
| Direct sow, transplant or set out | Selected method                 | Name the actual action and use its own timing data.                                                                                                                                            |
| Tend                              | Active crop                     | Offer a recurring check for moisture, growth and pests. Add specific thinning, support or feeding instructions only when supported by crop evidence. Stop on removal or at the configured end. |
| Harvest                           | Harvestable plants              | Show a range. Record whether maturity starts at sowing or transplanting. Label uncertain estimates and keep the current 14-day succession assumption visible.                                  |
| Finish or maintain                | End of season                   | Clear annuals or schedule perennial inspection where supported.                                                                                                                                |

## Date rules

1. Preserve explicit user dates and completed, edited or snoozed work.
2. Calculate a crop-specific date from the relevant frost anchor where supplied. Use the zone window as a cross-check. If they disagree, show both and ask for a choice. Never reinterpret a spring offset as a fall offset.
3. When only a zone month range is known, show it as a range. Label a first-day reminder as the window opening. Where no evidence exists, ask for a date or show the missing input.
4. When a planting moves, show a before-and-after preview. Shift relative tasks, keep frost references visible, and flag impossible sequences. Preserve manual overrides and allow one undo.
5. Keep existing direct-sown plantings unchanged. Offer a review before adding new tasks to older gardens.

## Catalog baseline

Catalog `2026.12.15-bedae2dc7357` contains 1,972 varieties and 609 species records.
Of the varieties, 1,435 have both spacing and maturity, 149 have maturity but
no spacing, and 388 lack maturity. 1,841 have some outdoor timing evidence
from a direct-sow or transplant window in at least one zone or a frost offset.
That count does not establish coverage in any specific garden.

A local P5A preview audit of all 2,581 records using zone 7a, April 15 last
frost, 2026, the default method and no personal overrides produced the following
results. These are timing counts, independent of spacing or map eligibility.

| Preview outcome                   | Records |
| --------------------------------- | ------: |
| Dated through harvest             |   1,460 |
| Needs outdoor planting date       |     747 |
| Needs harvest or removal date     |     322 |
| Needs indoor timing confirmation  |      11 |
| Needs outdoor timing confirmation |      41 |

## First release checks

- Zone 7, April 15 last frost, Cherokee Purple from seed. Show February 25 for indoor starting, April 22–28 for hardening, April 29 for transplanting and April–May as the broader transplant window. These are examples computed from the current catalog.
- Purchased starts omit seed starting. Direct sowing omits both indoor starting and hardening. A crop without maturity never receives a fabricated harvest date.
- Preview a variety missing only spacing. Timing remains visible, and the app explains why map placement needs spacing.
- Fill a 32-plant bed. Produce one bed-preparation reminder. Reopening, editing, completing, undoing and removing plantings never duplicate shared tasks or discard personal edits.
- Compare the same planting across the library, placement, Tasks and Calendar, including a season spanning New Year.
