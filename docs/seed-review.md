# Seed data review

## Results

The comparison starts with catalog `2026.12.15-bedae2dc7357`. Both builds retain
2,581 plants and 21,880 relations. The standard catalog uses the original
CC BY 4.0 Wind River Greens variety records. The two extra row spacings come
from the explicit sowing instructions for Chioggia beet and French Breakfast
radish. These are independent of the store listings.

| Field                   | Standard additions | Extra in the private build |
| ----------------------- | -----------------: | -------------------------: |
| Germination days        |              1,601 |                          0 |
| Seeding method          |              1,273 |                          7 |
| Planting depth          |                213 |                         65 |
| Germination temperature |                  2 |                         76 |
| Growth habit            |                 45 |                         30 |
| Heat tolerant           |                 34 |                         60 |
| Cold tolerant           |                  6 |                         43 |
| Row spacing             |                  2 |                         43 |
| Plant height            |                  0 |                          6 |
| Container friendly      |                  0 |                         11 |
| Plant spacing           |                  0 |                          1 |
| **Total**               |          **3,176** |                    **342** |

The standard additions cover 1,618 varieties. The private additions cover
111 varieties, some of which already received standard additions. See the
[standard gap inventory](plant-gaps/current/plant-gaps.md). Its Filled column
counts the manual reviewed supplement only.

## Matching and exclusions

Of 1,049 products, 155 matched 117 distinct varieties. The remaining 894
include 844 unmatched products, 31 excluded product types, 15 missing
scientific names and four ambiguous matches. Formatting, accents and a crop
prefix or suffix can differ. The botanical name and normalized variety name
must uniquely identify a single variety. Sweet Alyssum, Sensation Mix and
Red Giant Mustard mapped to multiple records and were held out. Keep
Maxibel distinct from Maxibel Haricot Vert. Never transfer a variety claim
to its parent or siblings.

Across matched products, 780 field decisions preserved existing data, 25
held out vendor conflicts, 23 retained broader sun notes and 10 held out
unsupported or stage-dependent values. For example, the existing 72 days
to maturity for Cherokee Purple stays unchanged. Baby leaf and mature
lettuce spacing remain separate in the source. Onion day length is not
growth habit. Ignore retail data, descriptions, images, variants and tags.

## Building and reviewing locally

- `pnpm catalog:build` creates the standard offline catalog. Normal development,
  checks and Docker builds use this path.
- `pnpm catalog:private` creates an opt-in local catalog in the same ignored
  output directory using the supplied `docs/ST_data/seedtime_seeds_enriched.json`.
  It also writes `docs/ST_data/local-review.json` with every product decision,
  candidate slugs, grouped field evidence, URLs and accepted values. A subsequent
  standard build replaces the private output. To use the private catalog in
  development, run `pnpm --parallel --filter @sproutscout/server --filter @sproutscout/web dev`
  immediately after the private build.
- The private additions were checked against the supplied snapshot, without
  independent verification of every product page. Redistribution permission
  was not established under the [store terms](https://seedtime.us/policies/terms-of-service).
  Keep the private output local. Do not publish it or treat it as CC BY.
  Both the input and accepted facts are pinned by digest. Review any change
  to the source, matched IDs, slugs, botanical names, URLs or values before
  accepting new digests. The original data and review files are excluded
  from Git and the Docker build context.

## Behavior

All additions are applied after existing care and reviewed facts. Existing
field sources, zeroes, false values and household edits take precedence.
Store days, centimeters and Celsius ranges with both endpoints. Use derived
midpoints only for existing single-value distance fields. Cold tolerance
never changes frost timing. A missing positive flag stays unknown.

New direct-sow and indoor seed plans save the germination range when available.
One editable reminder starts on the earliest expected day. The plan shows the
whole window. Purchased starts, perennial sets and older saved plans receive
no automatic reminder. Block guidance describes the planned planting method,
depth, support and seasonal tolerances without moving dates.
