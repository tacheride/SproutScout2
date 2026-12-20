---
name: sproutscout-catalog
description: Review SproutScout plant datasets, produce gap inventories or apply approved fill-only enrichment with provenance and separate private release handling.
---

# Enrich the plant catalog

Read [source policy](../../../docs/decisions/catalog-source-policy.md) and [seed review](../../../docs/seed-review.md). For a review request, report candidate additions and uncertainties without importing. A conditional deployment request alone does not authorize adding proposed facts. If the user asks to import and deploy when safe, check both the proposed changes and local deployment prerequisites before proceeding. For an approved import, preserve a pre-build catalog snapshot outside tracked files. Compare like profiles.

## Match and classify

1. Inspect records, units, citations and distribution rights. Count populated records directly. Ignore retail data, images and unrelated prose.
2. Match unique variety name and taxon, then confirm raw ID, slug and botanical identity. Treat aliases as candidates. Separate ambiguous names, sibling cultivars, microgreens and growth stages. Group vendors before proposing values and hold conflicting fields.
3. Accept only absent, blank, null or unknown fields without existing evidence or populated quality. Protect zero, false, household edits and richer existing notes. Preserve ranges where supported. Mark unit conversions and explicit scalar midpoints derived. Keep cold and frost tolerance distinct. Reject unclear maturity anchors and transplant temperatures presented as germination guidance.

## Apply and verify

- Use the normalizer for licensed inputs. Add individually checked facts through `packages/catalog/data/reviewed-facts.json` and the guards in `packages/catalog/src/enrich.ts`. Preserve raw files and keep private material out of Git and image layers.
- Run catalog tests and `pnpm catalog:build`. Refresh standard reports with `node packages/catalog/scripts/gaps.mjs` and `pnpm --filter @sproutscout/catalog coverage-report` when the standard catalog changes. For local Seedtime work, run `pnpm catalog:private` last and inspect the ignored local review. Both builds write the same output path. Investigate digest changes before accepting new pins.
- Compare all prior slugs, protected values, provenance and relations. Check duplicate writes and cross-profile leakage against the original citations. Report per-field counts, unique plants, exclusions and the incremental private contribution. Distinguish snapshot checks from independent page verification.
