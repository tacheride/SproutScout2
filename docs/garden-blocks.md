# Garden Blocks

Open a bed or pot from the garden map and choose **Garden Blocks**. The planner
uses the garden timeline's year initially. Its year arrows and Spring, Summer
and Fall tabs only change the preview. They do not move the garden timeline.

## Layout and plans

Rectangular beds can use the entire bed or up to four strips along the longer
axis. Suggested splits keep each strip at least 60 cm wide. An 8 × 4 ft bed
starts with a 3 + 3 + 2 ft suggestion. **Edit blocks** transfers width between
neighbors in 1 ft or 30 cm steps. Pots and nonrectangular beds use one block.
The layout is shared across years. Clear assigned plans before changing the
layout, resizing or removing the growing area. Use **Change plan** to replace
a single season without disturbing the other blocks.

Search the 13 plans by name, crop or variety. For example, searching for
**Purple Beauty** finds Sweet peppers. Plans that fit the selected block
and dates appear first. Kitchen herbs and Purple pods need only 18 inches
of width. For outdoor sowing throughout the season, try Colorful roots,
Pickle patch, Purple pods, Zucchini basket or Okra harvest.

| Template        | Spring                  | Summer                             | Fall                    |
| --------------- | ----------------------- | ---------------------------------- | ----------------------- |
| Tomato season   | French Breakfast radish | Cherokee Purple tomato             | Grand Rapids lettuce    |
| Salad garden    | Grand Rapids lettuce    | Maxibel bush beans                 | Spinach                 |
| Summer crunch   | Sugar Snap peas         | Little Leaf cucumber               | Red Russian kale        |
| Colorful roots  | Paris Market carrot     | Chioggia beet                      | French Breakfast radish |
| Squash & greens | Spinach                 | Early Prolific Straightneck squash | Grand Rapids lettuce    |
| Kitchen herbs   | Cilantro                | Spicy Globe basil                  | Rocket arugula          |
| Pickle patch    | Fernleaf dill           | Boston Pickling cucumber           | French Breakfast radish |
| Sweet peppers   | Spinach                 | Purple Beauty bell pepper          | Hakurei turnip          |
| Purple pods     | Paris Market carrot     | Royal Burgundy bush bean           | Rocket arugula          |
| Stir-fry garden | Spinach                 | Japanese Purple Pickling eggplant  | Joi Choi bok choy       |
| Zucchini basket | French Breakfast radish | Partenon zucchini                  | Spinach                 |
| Peas & pesto    | Sugar Snap peas         | Genovese basil                     | Grand Rapids lettuce    |
| Okra harvest    | Hakurei turnip          | Carmine Splendor okra              | Cilantro                |

The templates are planning estimates. The planner uses the garden's last spring
and first fall frost, zone and sun, resolved catalog facts and personal care
overrides. Spring and summer use template offsets, the opening of the zone
window and available crop offsets. Fall works backward from the first frost
with a buffer for harvest. Fall timing is estimated even when the only published
window is for spring. The estimates do not model soil temperature, shortening
days or actual weather. A spring frost before a fall frost in the same calendar
year is required.

The preview shows the period each crop occupies the soil, indoor starts,
estimated harvests, spacing-based capacity and generated tasks. Harvest windows
use the 14-day Growing Plan assumption. Allowing indoor starts before the
preceding harvest helps avoid delays between crops. Gaps can remain between
rounds, and the block stays reserved throughout. The seasonal tabs illustrate
the three rounds. Use the dated bed map to see what occupies the space on a
specific day.

The capacity is an estimate for a grid without walking paths. When catalog row
spacing exceeds plant spacing, whole rows are skipped to respect that minimum.
Where only plant spacing is available it is used in both directions. Dense
direct-sown crops can have large counts. The map caps artwork density for
readability. Each crop gets one planting with a quantity and one schedule.
The actual sequence must fit the space, finish before fall frost and avoid
existing plantings. A family match in the preceding three years prompts a
rotation warning.

## Storage and editing

- Layout weights and per-year assignments live in the optional area field
  `blocks`. Migration 0004 adds a nullable JSON text column. Older areas
  keep their plantings and have no assigned plans.
- Each assignment refers to three planting IDs. The position is a representative
  grid site. The area assignment defines the reserved strip. Calendar or map
  changes to individual members go through the block editor. Standalone tasks
  can still be completed, edited or snoozed independently.
- The block, plantings and generated tasks are saved in one IndexedDB history
  command. Replacing and clearing retire the linked plantings and their pending
  generated work. Completed, edited and snoozed work is preserved. Bed prep
  uses the existing shared reminder per bed and planting week.
- The layout is checked again at write time. Concurrent changes and occupied
  space prevent stale previews from overwriting work. Undo and redo use the
  existing session history. No separate synchronization service is required.

## Verification

Run `pnpm check`. Focused checks live in
`apps/web/src/garden/blockPlans.test.ts` and `tests/e2e/blocks.spec.ts`.
The browser test covers the local example garden, a frost conflict, two
assignments, seasonal views, reload, clearing, undo, Tasks and Calendar.
