# Vendored plant data

This folder contains the source snapshot supplied from
`C:\1\SeasonBed\seasonbed-planner\seasonbed-planner\data\plant-variety-database`.
The original files are retained without edits. Verify their SHA-256 hashes with
`pnpm --filter @sproutscout/catalog verify-source`.

## Snapshot contents

| File                    | Rows (excluding header) | Use                                        |
| ----------------------- | ----------------------: | ------------------------------------------ |
| `varieties.csv`         |                   1,972 | Variety records and care fields            |
| `planting_calendar.csv` |                  20,728 | Variety planting windows by USDA zone      |
| `companion_plants.csv`  |                  21,880 | Companion and antagonist terms and reasons |
| `sources.csv`           |                   2,327 | Per-variety source citations               |
| `care-overrides.csv`    |                     123 | Source-linked soil, pH, and water values   |
| `categories.csv`        |                      30 | Category names and descriptions            |
| `zones.csv`             |                      13 | USDA zone temperature and season reference |
| `LICENSE`               |                       — | CC BY 4.0 license supplied with the data   |
| `SOURCE-README.md`      |                       — | Upstream description retained verbatim     |

The upstream README also describes `nutrition.csv`, but that file was not in
the supplied folder and is not included in this snapshot.

The upstream revision or release identifier was not supplied. The checksums
identify the exact local snapshot used here without claiming an upstream Git
commit. Regenerate `SHA256SUMS` only when intentionally replacing the source
snapshot.

## Core crop enrichment

The catalog also vendors GardenTrack's 2026.07 public crop database and its
per-field provenance file. They contain 153 crop records and are licensed CC BY
4.0. The README supplied with the download is retained alongside both JSON
files. `data/core-crops.yml` is generated from these files; every included
field value must have at least two distinct cited source URLs. Values with one
source, no citation, or only human-review status are omitted. Numeric ranges
mapped into single-number fields are stored as marked midpoints.

The upstream provenance file reports that 3,679 of 4,244 crop-field values
(86.7%) have at least one cited source; that figure describes the upstream
download, not SproutScout's stricter two-source subset. See
`packages/catalog/scripts/build-core-crops.mjs` for the merge rules.

## USDA family reference

`usda-plants-2026-12-13.zip` is the USDA PLANTS checklist archived by GBIF,
versioned 2026-12-13 and licensed CC0. Its `NameUsage.tsv` is retained under
`usda-plants-2026-12-13/`. SproutScout uses accepted genus records to populate
plant families. The generated crosswalk is
`packages/catalog/data/genus-family-map.csv`; it retains the USDA family,
accepted family, source URLs, and owner-review status. A small set of updated
accepted-family names for crop rotation is documented in
`packages/catalog/data/family-normalizations.csv` from Kew's WCVP/POWO. The
archive metadata is retained next to the TSV.

## Processing rules

- Raw source files remain unchanged. Normalized and enriched catalog output is
  generated separately by the catalog pipeline.
- A source-backed value may fill an empty field only when its citation supports
  that field. Core crop values from two or more distinct source URLs take
  precedence over variety-level values; field quality and source URLs remain
  visible in normalized catalog output.
- Every normalized field records whether it is source, verified, derived, or
  missing. Data without a supported value stays null and displays as “Not
  listed.”
- `care-overrides.csv` values join by `variety_id` and may fill only the
  corresponding empty soil type, soil pH, or water requirement field.
- Source attribution and field-level provenance are carried into catalog
  output; the app must show the required attribution in plant details and About.
