# Plant catalog source policy

Date: 2026-12-14

## Decision

Start from the plant-variety dataset supplied by the project owner. Use its
per-variety citations and the accompanying `care-overrides.csv` when filling
catalog fields. Additional values may be added when a cited source explicitly
supports the field; keep the source URL and field-quality status with the
normalized record. Do not infer agronomy facts from unrelated fields or fill
gaps to make a record look complete.

The owner approved adapting the dataset to SproutScout's plant schema and
researching other sources for missing fields. The initial enrichment priority
is the catalog fields used by planning: spacing, maturity timing, sun, water,
soil type, soil pH, frost tolerance, and zone calendars. Taxonomy families are
handled through a separately reviewable genus map.

## Attribution and snapshot handling

The supplied source bundle and the GardenTrack crop supplement are CC BY 4.0.
The USDA family reference is CC0; selected current taxonomy corrections use
Kew WCVP under CC BY 3.0. Keep these licenses and attributions with the raw
files and show the required attribution in plant details and About.
The supplied directory did not include an upstream commit or release ID, so
the snapshot is identified by SHA-256 checksums instead of an invented Git
revision. The upstream README describes `nutrition.csv`, but that file was not
present in the supplied bundle and is not ingested.

## Enrichment rules

- Existing raw source files stay unchanged; generated catalog data is separate.
- Core crop facts with citations from at least two distinct source URLs take
  precedence except for spacing and maturity. Keep usable variety-specific
  spacing and maturity, using crop-level values only for gaps. Their provenance and
  quality are retained at field level. Other care supplements fill blanks
  only.
- A supplement must match both variety ID and slug and contain its source URL.
- Map text to an enum only when the meaning is unambiguous. Preserve source
  wording in `sunNotes` and `waterNotes` when the enum cannot express it.
- Unit conversions and explicit range midpoints are marked derived.
- Empty or unsupported values stay null or unknown and display as Not listed.
- Before using a new dataset, confirm its license permits redistribution and
  preserve its required attribution.

## Fill-only review batches

Keep research files separate from the app. Add only checked facts to
`packages/catalog/data/reviewed-facts.json`. Match the botanical name and
catalog slug plus the raw variety ID (null for species). Check the cited
page against the exact taxon, growth stage, use, method, units and date
anchor. Record the URL and mark conversions and midpoints as derived.
Keep pH ranges. Do not republish source prose, images or third-party datasets
without appropriate rights. Keep ambiguous and unsupported values out.

The supplement runs after normalization. A blank, null or unknown value
with no competing field provenance may be filled. Zero and false are
populated. An upstream fill or identity change stops the build for review.
Remove superseded rows before accepting a new baseline. The catalog test
pins the pre-supplement digest and checks the entire result against permitted
additions. Review upstream changes before updating that digest. Household
overrides are separate and take precedence in the client.

Run `pnpm catalog:build`, then `node packages/catalog/scripts/gaps.mjs`
and `pnpm --filter @sproutscout/catalog coverage-report` to refresh reports.
The current inventory lives under `docs/plant-gaps/current/`.

## Current evidence

See [catalog coverage](../catalog-coverage.md) for counts, unmapped fields, and
the existing care-supplement contribution. The raw snapshot and its file list
are documented in [data/source/README.md](../../data/source/README.md).

See the [seed data review](../seed-review.md) for seed field provenance, local-only review, and release exclusions.
