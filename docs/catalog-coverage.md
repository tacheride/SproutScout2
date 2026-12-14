# Plant catalog coverage

Generated from the owner-supplied snapshot and GardenTrack core crop data on 2026-12-14.
This report describes SproutScout's normalized fields, not every column in the
source CSVs. Source text is not treated as fact unless it maps unambiguously.

## Snapshot

- Variety records: 1972
- Normalized variety records: 1972
- Generated species parent records: 609
- Calendar rows: 20728
- Companion rows: 21880; normalized relations: 21880
- Unresolved companion terms: 602 unique names
- Citation rows: 2327; varieties with at least one citation: 1822
- Care override rows: 123
- Core crop supplements: 153; fields with two or more source URLs: 1418
- Core-only catalog entries added where no exact taxonomy match existed: 60
- USDA PLANTS plus Kew WCVP family mapping covers: 1955 varieties; 12 genera remain unmatched
- Categories mapped to unknown pending better evidence: 36
- Family audit of required rotation groups: Solanaceae 205/205; Brassicaceae 153/153; Cucurbitaceae 131/131; Fabaceae 121/121; Amaryllidaceae 52/52; Apiaceae 43/43; Amaranthaceae 20/20; Asteraceae 168/168
- Upstream release/commit ID: not included in the supplied folder; see the checksums in `data/source/SHA256SUMS`.

The supplied upstream README describes `nutrition.csv`, but that file was not
present in the provided folder. No nutrition records are assumed.

## SproutScout field coverage

Percentages use 1972 source variety rows. “Source” means a value
was present in a source field or its cited care supplement. “Derived” means a
transparent normalization such as an explicit numeric range midpoint.

| Field | Input | Present | Verified | Source | Derived | Missing |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Scientific name | scientific_name | 1972 (100.0%) | 0 | 1972 | 0 | 0 |
| Family | USDA PLANTS + Kew WCVP corrections | 1955 (99.1%) | 725 | 1230 | 0 | 17 |
| SproutScout category | category + growing_season | 1936 (98.2%) | 296 | 1382 | 258 | 36 |
| Life cycle | life_cycle | 1972 (100.0%) | 465 | 1357 | 150 | 0 |
| Plant height | plant_height | 1833 (93.0%) | 0 | 0 | 1833 | 139 |
| Plant spacing | plant_spacing | 1737 (88.1%) | 0 | 0 | 1737 | 235 |
| Row spacing | not supplied | 427 (21.7%) | 0 | 0 | 427 | 1545 |
| Container suitability | is_container_friendly | 1252 (63.5%) | 0 | 1252 | 0 | 720 |
| Days to maturity | days_to_harvest | 1582 (80.2%) | 0 | 334 | 1248 | 390 |
| Sun | sun_requirement | 1303 (66.1%) | 770 | 533 | 0 | 669 |
| Sun source detail | sun_requirement | 1972 (100.0%) | 0 | 1972 | 0 | 0 |
| Water needs | water_requirement + care-overrides.csv | 1197 (60.7%) | 727 | 451 | 19 | 775 |
| Water source detail | water_requirement + care-overrides.csv | 1918 (97.3%) | 0 | 1918 | 0 | 54 |
| Soil type | soil_type + care-overrides.csv | 1959 (99.3%) | 756 | 1203 | 0 | 13 |
| Soil pH | soil_ph + care-overrides.csv | 1421 (72.1%) | 587 | 834 | 0 | 551 |
| Frost tolerance | not supplied as a direct field | 573 (29.1%) | 573 | 0 | 0 | 1399 |
| Indoor sow timing | explicit sowing_method wording | 868 (44.0%) | 0 | 0 | 868 | 1104 |
| Direct sow timing | GardenTrack crop provenance | 218 (11.1%) | 7 | 0 | 211 | 1754 |
| Transplant timing | GardenTrack crop provenance | 149 (7.6%) | 29 | 0 | 120 | 1823 |
| Minimum USDA zone | usda_zone_min | 1972 (100.0%) | 98 | 1874 | 0 | 0 |
| Maximum USDA zone | usda_zone_max | 1972 (100.0%) | 95 | 1877 | 0 | 0 |
| Zone calendars | planting_calendar.csv | 1889 (95.8%) | 0 | 1889 | 0 | 83 |

## Field coverage by category

Counts show records with non-missing normalized values. Category classification
is the catalog's normalized category, including unknown where source text did
not support a safe mapping.

| Category | Records | Scientific name | Family | SproutScout category | Life cycle | Plant height | Plant spacing | Row spacing | Container suitability | Days to maturity | Sun | Sun source detail | Water needs | Water source detail | Soil type | Soil pH | Frost tolerance | Indoor sow timing | Direct sow timing | Transplant timing | Minimum USDA zone | Maximum USDA zone | Zone calendars |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| cool_season | 150 | 150 | 150 | 150 | 150 | 138 | 143 | 22 | 136 | 147 | 45 | 150 | 33 | 150 | 150 | 142 | 9 | 36 | 3 | 0 | 150 | 150 | 150 |
| flower | 664 | 664 | 658 | 664 | 664 | 651 | 590 | 2 | 199 | 531 | 439 | 664 | 409 | 617 | 662 | 311 | 107 | 414 | 168 | 102 | 664 | 664 | 663 |
| herb | 116 | 116 | 116 | 116 | 116 | 112 | 112 | 15 | 64 | 115 | 99 | 116 | 99 | 114 | 116 | 81 | 69 | 82 | 15 | 5 | 116 | 116 | 116 |
| perennial | 439 | 439 | 430 | 439 | 439 | 422 | 359 | 134 | 417 | 216 | 269 | 439 | 296 | 437 | 439 | 420 | 145 | 111 | 1 | 13 | 439 | 439 | 358 |
| unknown | 36 | 36 | 36 | 0 | 36 | 35 | 20 | 1 | 33 | 7 | 11 | 36 | 33 | 36 | 35 | 33 | 1 | 3 | 1 | 0 | 36 | 36 | 36 |
| warm_season | 567 | 567 | 565 | 567 | 567 | 475 | 513 | 253 | 403 | 566 | 440 | 567 | 327 | 564 | 557 | 434 | 242 | 222 | 30 | 29 | 567 | 567 | 566 |

## Existing care supplements

The core crop supplement contains 1418 cited field values across
153 crops. Values shown below have at least two
distinct source URLs; fields with weaker provenance remain absent.

| Core crop field | Crops with a value |
| --- | ---: |
| category | 64 |
| daysToMaturity | 56 |
| family | 123 |
| frostTolerant | 119 |
| lifeCycle | 124 |
| plantHeightCm | 103 |
| rowSpacingCm | 71 |
| soilPh | 83 |
| soilType | 143 |
| sowDirectDaysRelativeLastFrost | 38 |
| sowIndoorWeeksBeforeFrost | 28 |
| spacingCm | 112 |
| sun | 135 |
| transplantDaysAfterLastFrost | 27 |
| usdaZoneMax | 27 |
| usdaZoneMin | 31 |
| waterNeeds | 134 |

Only blank source fields are filled, and care overrides must match both the
original numeric ID and slug. The number of blank fields this supplement can
fill is:

| Field | Fillable rows |
| --- | ---: |
| Soil type | 123 |
| Soil pH | 20 |
| Water requirement | 29 |

These care overrides include a source URL per row. The loader retains those
URLs when a supplement is applied. Existing nonblank values are never replaced.

## Source comparison and recommendation

| Source | Coverage and license | Role in this catalog |
| --- | --- | --- |
| Owner-supplied Wind River Greens Plant Variety Database | 1,972 varieties; CC BY 4.0; per-variety citations retained where supplied | Keep as the primary variety catalog and preserve its field-level source wording. |
| GardenTrack plant database and provenance | 153 core crops; 1,418 values meet the two-distinct-URL threshold; CC BY 4.0 | Use as the cited core-crop supplement for missing planning fields, retaining each field's source URLs. |
| USDA PLANTS taxonomy snapshot | CC0; family matches for 1955 source varieties | Use for genus-to-family mapping where accepted taxonomy entries are available. |
| Kew WCVP corrections | CC BY 3.0; selected family changes and synonym normalization | Apply only documented taxonomy corrections and keep the supporting page URL. |
| OpenFarm archive | No archive was present in the supplied data folder | Do not merge an uninspected copy. Reconsider if a redistributable archive is provided. |

Recommendation: retain the owner-supplied variety data as the base, use
GardenTrack only for cited per-field enrichment, and keep USDA/Kew taxonomy
references separate from horticultural-care claims. This is recorded in
docs/decisions/catalog-source-policy.md.

## Most represented home-garden crops

The supplied file contains no independent measure of home-garden popularity. This
table ranks species by the number of linked variety records in the provided
dataset (a representation proxy), then alphabetically. It does not claim these
are the 150 most popular crops in the general population. Coverage counts linked
variety rows; species without varieties use the species record itself.

| Crop | Variety records | Data | Family | Spacing | Row spacing | Maturity | Sun | Water | Frost | Zone calendar |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Tomato (Solanum lycopersicum) | 88 | 88/88 | 88/88 | 88/88 | 88/88 | 88/88 | 88/88 | 88/88 | 88/88 | 88/88 |
| Bean (Phaseolus vulgaris) | 70 | 70/70 | 70/70 | 63/70 | 0/70 | 70/70 | 70/70 | 4/70 | 0/70 | 70/70 |
| Herb (Brassica oleracea) | 64 | 64/64 | 64/64 | 60/64 | 0/64 | 64/64 | 64/64 | 2/64 | 0/64 | 64/64 |
| Pepper (Capsicum annuum) | 60 | 60/60 | 60/60 | 60/60 | 60/60 | 60/60 | 60/60 | 60/60 | 60/60 | 60/60 |
| Herb (Helianthus annuus) | 58 | 58/58 | 58/58 | 43/58 | 0/58 | 58/58 | 58/58 | 58/58 | 0/58 | 58/58 |
| Herb (Antirrhinum majus) | 56 | 56/56 | 56/56 | 56/56 | 0/56 | 54/56 | 56/56 | 56/56 | 0/56 | 56/56 |
| Lettuce (Lactuca sativa) | 50 | 50/50 | 50/50 | 49/50 | 0/50 | 50/50 | 50/50 | 2/50 | 0/50 | 50/50 |
| Root Vegetable (Brassica rapa) | 40 | 40/40 | 40/40 | 32/40 | 0/40 | 40/40 | 40/40 | 40/40 | 0/40 | 40/40 |
| Squash (Cucurbita pepo) | 37 | 37/37 | 37/37 | 32/37 | 0/37 | 37/37 | 37/37 | 2/37 | 0/37 | 37/37 |
| Microgreen (Pisum sativum) | 36 | 36/36 | 36/36 | 35/36 | 0/36 | 36/36 | 36/36 | 3/36 | 0/36 | 36/36 |
| Root Vegetable (Zinnia elegans) | 36 | 36/36 | 36/36 | 36/36 | 0/36 | 36/36 | 36/36 | 36/36 | 36/36 | 36/36 |
| Corn (Zea mays) | 32 | 32/32 | 32/32 | 32/32 | 32/32 | 32/32 | 32/32 | 32/32 | 32/32 | 32/32 |
| Flower (Matthiola incana) | 31 | 31/31 | 31/31 | 13/31 | 0/31 | 31/31 | 31/31 | 1/31 | 0/31 | 31/31 |
| Melon (Cucumis melo) | 31 | 31/31 | 31/31 | 31/31 | 31/31 | 31/31 | 31/31 | 31/31 | 31/31 | 31/31 |
| Eggplant (Solanum melongena) | 30 | 30/30 | 30/30 | 30/30 | 30/30 | 30/30 | 30/30 | 30/30 | 30/30 | 30/30 |
| Flower (Celosia argentea) | 29 | 29/29 | 29/29 | 29/29 | 0/29 | 28/29 | 29/29 | 29/29 | 29/29 | 29/29 |
| Herb (Cucumis sativus) | 29 | 29/29 | 29/29 | 29/29 | 29/29 | 29/29 | 29/29 | 29/29 | 29/29 | 29/29 |
| Flower (Eustoma grandiflorum) | 25 | 25/25 | 25/25 | 23/25 | 0/25 | 25/25 | 25/25 | 5/25 | 0/25 | 25/25 |
| Allium (Allium cepa) | 22 | 22/22 | 22/22 | 20/22 | 0/22 | 22/22 | 22/22 | 2/22 | 0/22 | 22/22 |
| Root Vegetable (Raphanus sativus) | 22 | 22/22 | 22/22 | 15/22 | 0/22 | 22/22 | 22/22 | 0/22 | 0/22 | 22/22 |
| Root Vegetable (Lathyrus odoratus) | 21 | 21/21 | 21/21 | 21/21 | 0/21 | 20/21 | 21/21 | 3/21 | 0/21 | 21/21 |
| Flower (Callistephus chinensis) | 19 | 19/19 | 19/19 | 13/19 | 0/19 | 19/19 | 19/19 | 0/19 | 0/19 | 19/19 |
| Flower (Cosmos bipinnatus) | 17 | 17/17 | 17/17 | 17/17 | 0/17 | 16/17 | 17/17 | 17/17 | 17/17 | 17/17 |
| Root Vegetable (Daucus carota) | 17 | 17/17 | 17/17 | 17/17 | 17/17 | 17/17 | 17/17 | 17/17 | 0/17 | 17/17 |
| Pepper (Capsicum chinense) | 15 | 15/15 | 15/15 | 15/15 | 0/15 | 15/15 | 15/15 | 0/15 | 0/15 | 15/15 |
| Herb (Ocimum basilicum) | 14 | 14/14 | 14/14 | 14/14 | 0/14 | 14/14 | 14/14 | 14/14 | 14/14 | 14/14 |
| Lettuce (Cichorium intybus) | 14 | 14/14 | 14/14 | 14/14 | 14/14 | 14/14 | 14/14 | 14/14 | 14/14 | 14/14 |
| Squash (Cucurbita maxima) | 13 | 13/13 | 13/13 | 10/13 | 0/13 | 13/13 | 13/13 | 0/13 | 0/13 | 13/13 |
| Succulent (Helichrysum bracteatum) | 13 | 13/13 | 13/13 | 13/13 | 0/13 | 13/13 | 13/13 | 7/13 | 0/13 | 13/13 |
| Fruit Tree (Malus domestica) | 12 | 12/12 | 12/12 | 1/12 | 0/12 | 10/12 | 12/12 | 12/12 | 12/12 | 12/12 |
| Microgreen (Brassica juncea) | 12 | 12/12 | 12/12 | 12/12 | 12/12 | 12/12 | 12/12 | 12/12 | 0/12 | 12/12 |
| Flower (Delphinium elatum) | 10 | 10/10 | 10/10 | 9/10 | 0/10 | 9/10 | 10/10 | 3/10 | 0/10 | 10/10 |
| Flower (Tagetes patula) | 10 | 10/10 | 10/10 | 10/10 | 0/10 | 9/10 | 10/10 | 10/10 | 0/10 | 10/10 |
| Flower (Viola cornuta) | 10 | 10/10 | 10/10 | 9/10 | 0/10 | 10/10 | 10/10 | 3/10 | 0/10 | 10/10 |
| Melon (Citrullus lanatus) | 10 | 10/10 | 10/10 | 10/10 | 10/10 | 10/10 | 10/10 | 10/10 | 10/10 | 10/10 |
| Flower (Scabiosa atropurpurea) | 9 | 9/9 | 9/9 | 8/9 | 0/9 | 9/9 | 9/9 | 4/9 | 0/9 | 9/9 |
| Herb (Petroselinum crispum) | 9 | 9/9 | 9/9 | 9/9 | 0/9 | 9/9 | 9/9 | 9/9 | 9/9 | 9/9 |
| Berry (Vaccinium corymbosum) | 8 | 8/8 | 8/8 | 8/8 | 8/8 | 3/8 | 8/8 | 8/8 | 8/8 | 8/8 |
| Flower (Tagetes erecta) | 8 | 8/8 | 8/8 | 8/8 | 0/8 | 7/8 | 8/8 | 8/8 | 8/8 | 8/8 |
| Root Vegetable (Beta vulgaris) | 8 | 8/8 | 8/8 | 6/8 | 0/8 | 8/8 | 8/8 | 0/8 | 0/8 | 8/8 |
| Allium (Allium fistulosum) | 7 | 7/7 | 7/7 | 7/7 | 7/7 | 7/7 | 7/7 | 7/7 | 7/7 | 7/7 |
| Allium (Allium porrum) | 7 | 7/7 | 7/7 | 3/7 | 0/7 | 7/7 | 7/7 | 0/7 | 0/7 | 7/7 |
| Bean (Phaseolus lunatus) | 7 | 7/7 | 7/7 | 7/7 | 7/7 | 7/7 | 7/7 | 7/7 | 7/7 | 7/7 |
| Berry (Rubus idaeus) | 7 | 7/7 | 7/7 | 7/7 | 7/7 | 3/7 | 7/7 | 7/7 | 7/7 | 7/7 |
| Flower (Consolida ajacis) | 7 | 7/7 | 7/7 | 7/7 | 0/7 | 7/7 | 7/7 | 1/7 | 0/7 | 7/7 |
| Flower (Gomphrena globosa) | 7 | 7/7 | 7/7 | 5/7 | 0/7 | 7/7 | 7/7 | 5/7 | 0/7 | 7/7 |
| Flower (Lupinus polyphyllus) | 7 | 7/7 | 7/7 | 7/7 | 0/7 | 7/7 | 7/7 | 5/7 | 0/7 | 7/7 |
| Allium (Allium sativum) | 6 | 6/6 | 6/6 | 6/6 | 6/6 | 6/6 | 6/6 | 6/6 | 0/6 | 6/6 |
| Flower (Calendula officinalis) | 6 | 6/6 | 6/6 | 5/6 | 0/6 | 6/6 | 6/6 | 6/6 | 6/6 | 6/6 |
| Flower (Zinnia marylandica) | 6 | 6/6 | 6/6 | 6/6 | 0/6 | 6/6 | 6/6 | 1/6 | 0/6 | 6/6 |
| Herb (Perilla frutescens) | 6 | 6/6 | 6/6 | 5/6 | 0/6 | 6/6 | 6/6 | 6/6 | 6/6 | 6/6 |
| Lettuce (Brassica spp) | 6 | 6/6 | 6/6 | 3/6 | 0/6 | 6/6 | 6/6 | 0/6 | 0/6 | 6/6 |
| Flower (Centaurea cyanus) | 5 | 5/5 | 5/5 | 5/5 | 0/5 | 5/5 | 5/5 | 3/5 | 5/5 | 5/5 |
| Flower (Limonium sinuatum) | 5 | 5/5 | 5/5 | 4/5 | 0/5 | 5/5 | 5/5 | 4/5 | 0/5 | 5/5 |
| Flower (Papaver nudicaule) | 5 | 5/5 | 5/5 | 4/5 | 0/5 | 5/5 | 5/5 | 0/5 | 0/5 | 5/5 |
| Fruit Tree (Prunus persica) | 5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 | 0/5 | 5/5 | 5/5 |
| Herb (Foeniculum vulgare) | 5 | 5/5 | 5/5 | 5/5 | 0/5 | 5/5 | 5/5 | 5/5 | 0/5 | 5/5 |
| Herb (Lavandula angustifolia) | 5 | 5/5 | 5/5 | 5/5 | 0/5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 |
| Herb (Origanum vulgare) | 5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 |
| Houseplant (Monstera deliciosa) | 5 | 5/5 | 5/5 | 1/5 | 0/5 | 0/5 | 5/5 | 0/5 | 0/5 | 5/5 |
| Nut Tree (Carya illinoinensis) | 5 | 5/5 | 5/5 | 5/5 | 0/5 | 5/5 | 5/5 | 5/5 | 0/5 | 5/5 |
| Nut Tree (Corylus avellana) | 5 | 5/5 | 5/5 | 5/5 | 0/5 | 5/5 | 5/5 | 1/5 | 0/5 | 5/5 |
| Root Vegetable (Brassica napus) | 5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 |
| Root Vegetable (Solanum tuberosum) | 5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 | 0/5 | 5/5 |
| Allium (Allium schoenoprasum) | 4 | 4/4 | 4/4 | 4/4 | 0/4 | 4/4 | 4/4 | 4/4 | 4/4 | 4/4 |
| Bean (Vigna unguiculata) | 4 | 4/4 | 4/4 | 4/4 | 4/4 | 4/4 | 4/4 | 4/4 | 4/4 | 4/4 |
| Brassica (Lagenaria siceraria) | 4 | 4/4 | 4/4 | 4/4 | 4/4 | 4/4 | 4/4 | 4/4 | 4/4 | 4/4 |
| Flower (Lobularia maritima) | 4 | 4/4 | 4/4 | 4/4 | 0/4 | 4/4 | 4/4 | 4/4 | 4/4 | 4/4 |
| Herb (Anethum graveolens) | 4 | 4/4 | 4/4 | 4/4 | 4/4 | 4/4 | 4/4 | 4/4 | 0/4 | 4/4 |
| Nut Tree (Juglans regia) | 4 | 4/4 | 4/4 | 4/4 | 0/4 | 4/4 | 4/4 | 4/4 | 0/4 | 4/4 |
| Shade Tree (Acer palmatum) | 4 | 4/4 | 4/4 | 4/4 | 0/4 | 0/4 | 4/4 | 0/4 | 0/4 | 4/4 |
| Shade Tree (Gleditsia triacanthos) | 4 | 4/4 | 4/4 | 3/4 | 0/4 | 0/4 | 4/4 | 4/4 | 0/4 | 4/4 |
| Squash (Cucurbita moschata) | 4 | 4/4 | 4/4 | 4/4 | 4/4 | 4/4 | 4/4 | 4/4 | 4/4 | 4/4 |
| Tropical (Musa acuminata) | 4 | 4/4 | 4/4 | 3/4 | 0/4 | 4/4 | 4/4 | 1/4 | 0/4 | 4/4 |
| Allium (Allium ampeloprasum) | 3 | 3/3 | 3/3 | 3/3 | 0/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 |
| Flower (Agrostemma githago) | 3 | 3/3 | 3/3 | 2/3 | 0/3 | 3/3 | 3/3 | 0/3 | 0/3 | 3/3 |
| Flower (Amaranthus caudatus) | 3 | 3/3 | 3/3 | 3/3 | 0/3 | 3/3 | 3/3 | 3/3 | 0/3 | 3/3 |
| Flower (Clarkia amoena) | 3 | 3/3 | 3/3 | 1/3 | 0/3 | 3/3 | 3/3 | 1/3 | 0/3 | 3/3 |
| Flower (Dianthus caryophyllus) | 3 | 3/3 | 3/3 | 3/3 | 0/3 | 3/3 | 3/3 | 1/3 | 0/3 | 3/3 |
| Flower (Echinacea purpurea) | 3 | 3/3 | 3/3 | 3/3 | 0/3 | 1/3 | 3/3 | 3/3 | 3/3 | 3/3 |
| Flower (Gomphrena haageana) | 3 | 3/3 | 3/3 | 3/3 | 0/3 | 3/3 | 3/3 | 3/3 | 0/3 | 3/3 |
| Flower (Hydrangea macrophylla) | 3 | 3/3 | 3/3 | 3/3 | 0/3 | 0/3 | 3/3 | 3/3 | 0/3 | 3/3 |
| Flower (Nigella damascena) | 3 | 3/3 | 3/3 | 3/3 | 0/3 | 3/3 | 3/3 | 3/3 | 0/3 | 3/3 |
| Flower (Tagetes tenuifolia) | 3 | 3/3 | 3/3 | 2/3 | 0/3 | 3/3 | 3/3 | 3/3 | 0/3 | 3/3 |
| Flower (Trachymene coerulea) | 3 | 3/3 | 0/3 | 1/3 | 0/3 | 3/3 | 3/3 | 1/3 | 0/3 | 3/3 |
| Flower (Tropaeolum minus) | 3 | 3/3 | 3/3 | 3/3 | 0/3 | 3/3 | 3/3 | 2/3 | 0/3 | 3/3 |
| Fruit Tree (Ficus carica) | 3 | 3/3 | 3/3 | 1/3 | 0/3 | 2/3 | 3/3 | 3/3 | 3/3 | 3/3 |
| Fruit Tree (Prunus salicina) | 3 | 3/3 | 3/3 | 0/3 | 0/3 | 2/3 | 3/3 | 0/3 | 0/3 | 3/3 |
| Fruit Tree (Pyrus communis) | 3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 |
| Grass (Setaria italica) | 3 | 3/3 | 3/3 | 1/3 | 0/3 | 3/3 | 3/3 | 3/3 | 0/3 | 3/3 |
| Herb (Cynara cardunculus) | 3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 0/3 | 3/3 |
| Houseplant (Ficus lyrata) | 3 | 3/3 | 3/3 | 1/3 | 0/3 | 0/3 | 3/3 | 0/3 | 0/3 | 3/3 |
| Houseplant (Philodendron hederaceum) | 3 | 3/3 | 3/3 | 2/3 | 0/3 | 0/3 | 3/3 | 0/3 | 0/3 | 3/3 |
| Lettuce (Cichorium endivia) | 3 | 3/3 | 3/3 | 3/3 | 0/3 | 3/3 | 3/3 | 0/3 | 0/3 | 3/3 |
| Microgreen (Apium graveolens) | 3 | 3/3 | 3/3 | 2/3 | 0/3 | 3/3 | 3/3 | 0/3 | 0/3 | 3/3 |
| Ornamental Tree (Pyrus calleryana) | 3 | 3/3 | 3/3 | 3/3 | 0/3 | 0/3 | 3/3 | 3/3 | 0/3 | 3/3 |
| Root Vegetable (Pastinaca sativa) | 3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 |
| Shade Tree (Cercis canadensis) | 3 | 3/3 | 3/3 | 3/3 | 0/3 | 0/3 | 3/3 | 3/3 | 0/3 | 3/3 |
| Succulent (Aeonium arboreum) | 3 | 3/3 | 3/3 | 2/3 | 0/3 | 0/3 | 3/3 | 0/3 | 0/3 | 3/3 |
| Succulent (Haworthia fasciata) | 3 | 3/3 | 0/3 | 2/3 | 0/3 | 0/3 | 3/3 | 0/3 | 0/3 | 3/3 |
| Succulent (Sedum spurium) | 3 | 3/3 | 3/3 | 2/3 | 0/3 | 0/3 | 3/3 | 1/3 | 0/3 | 3/3 |
| Bean (Glycine max) | 2 | 2/2 | 2/2 | 2/2 | 0/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 |
| Berry (Rubus subgenus) | 2 | 2/2 | 2/2 | 0/2 | 0/2 | 1/2 | 2/2 | 0/2 | 0/2 | 2/2 |
| Berry (Vaccinium virgatum) | 2 | 2/2 | 2/2 | 2/2 | 0/2 | 2/2 | 2/2 | 0/2 | 0/2 | 2/2 |
| Flower (Achillea millefolium) | 2 | 2/2 | 2/2 | 2/2 | 0/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 |
| Flower (Ageratum houstonianum) | 2 | 2/2 | 2/2 | 2/2 | 0/2 | 2/2 | 2/2 | 0/2 | 0/2 | 2/2 |
| Flower (Atriplex hortensis) | 2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 0/2 | 0/2 | 2/2 |
| Flower (Dianthus barbatus) | 2 | 2/2 | 2/2 | 2/2 | 0/2 | 2/2 | 2/2 | 1/2 | 0/2 | 2/2 |
| Flower (Eryngium planum) | 2 | 2/2 | 2/2 | 1/2 | 0/2 | 2/2 | 2/2 | 1/2 | 0/2 | 2/2 |
| Flower (Gypsophila vaccaria) | 2 | 2/2 | 2/2 | 2/2 | 0/2 | 2/2 | 2/2 | 2/2 | 0/2 | 2/2 |
| Flower (Impatiens hawkeri) | 2 | 2/2 | 2/2 | 1/2 | 0/2 | 1/2 | 2/2 | 0/2 | 0/2 | 2/2 |
| Flower (Impatiens walleriana) | 2 | 2/2 | 2/2 | 1/2 | 0/2 | 1/2 | 2/2 | 0/2 | 0/2 | 2/2 |
| Flower (Ipomoea tricolor) | 2 | 2/2 | 2/2 | 2/2 | 0/2 | 2/2 | 2/2 | 2/2 | 0/2 | 2/2 |
| Flower (Monarda didyma) | 2 | 2/2 | 2/2 | 2/2 | 0/2 | 1/2 | 2/2 | 2/2 | 2/2 | 2/2 |
| Flower (Phlox paniculata) | 2 | 2/2 | 2/2 | 1/2 | 0/2 | 0/2 | 2/2 | 1/2 | 0/2 | 2/2 |
| Flower (Rhodanthe chlorocephala) | 2 | 2/2 | 2/2 | 2/2 | 0/2 | 2/2 | 2/2 | 1/2 | 0/2 | 2/2 |
| Flower (Rudbeckia hirta) | 2 | 2/2 | 2/2 | 2/2 | 0/2 | 2/2 | 2/2 | 2/2 | 0/2 | 2/2 |
| Flower (Salvia splendens) | 2 | 2/2 | 2/2 | 2/2 | 0/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 |
| Flower (Scabiosa caucasica) | 2 | 2/2 | 2/2 | 2/2 | 0/2 | 2/2 | 2/2 | 2/2 | 0/2 | 2/2 |
| Flower (Tanacetum parthenium) | 2 | 2/2 | 2/2 | 2/2 | 0/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 |
| Flower (Tropaeolum majus) | 2 | 2/2 | 2/2 | 2/2 | 0/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 |
| Flower (Zinnia haageana) | 2 | 2/2 | 2/2 | 1/2 | 0/2 | 2/2 | 2/2 | 0/2 | 0/2 | 2/2 |
| Fruit Tree (Prunus avium) | 2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 0/2 | 2/2 | 2/2 |
| Grass (Festuca rubra) | 2 | 2/2 | 2/2 | 0/2 | 0/2 | 0/2 | 2/2 | 2/2 | 0/2 | 2/2 |
| Grass (Liriope muscari) | 2 | 2/2 | 2/2 | 2/2 | 0/2 | 0/2 | 2/2 | 2/2 | 0/2 | 2/2 |
| Grass (Miscanthus sinensis) | 2 | 2/2 | 2/2 | 2/2 | 0/2 | 0/2 | 2/2 | 2/2 | 0/2 | 2/2 |
| Ground Cover (Ajuga reptans) | 2 | 2/2 | 2/2 | 2/2 | 0/2 | 0/2 | 2/2 | 2/2 | 0/2 | 2/2 |
| Ground Cover (Hedera helix) | 2 | 2/2 | 2/2 | 2/2 | 0/2 | 0/2 | 2/2 | 2/2 | 0/2 | 2/2 |
| Ground Cover (Phlox subulata) | 2 | 2/2 | 2/2 | 2/2 | 0/2 | 0/2 | 2/2 | 2/2 | 0/2 | 2/2 |
| Ground Cover (Thymus serpyllum) | 2 | 2/2 | 2/2 | 2/2 | 0/2 | 2/2 | 2/2 | 1/2 | 0/2 | 2/2 |
| Herb (Anthriscus cerefolium) | 2 | 2/2 | 2/2 | 2/2 | 0/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 |
| Herb (Coriandrum sativum) | 2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 0/2 | 2/2 |
| Herb (Eucalyptus gunnii) | 2 | 2/2 | 2/2 | 2/2 | 0/2 | 2/2 | 2/2 | 1/2 | 0/2 | 2/2 |
| Herb (Glebionis coronaria) | 2 | 2/2 | 2/2 | 2/2 | 0/2 | 2/2 | 2/2 | 0/2 | 0/2 | 2/2 |
| Herb (Melissa officinalis) | 2 | 2/2 | 2/2 | 2/2 | 0/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 |
| Herb (Mentha spicata) | 2 | 2/2 | 2/2 | 1/2 | 0/2 | 2/2 | 2/2 | 1/2 | 0/2 | 2/2 |
| Herb (Salvia officinalis) | 2 | 2/2 | 2/2 | 2/2 | 0/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 |
| Herb (Tagetes lucida) | 2 | 2/2 | 2/2 | 2/2 | 0/2 | 2/2 | 2/2 | 1/2 | 0/2 | 2/2 |
| Herb (Thymus vulgaris) | 2 | 2/2 | 2/2 | 2/2 | 0/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 |
| Houseplant (Ficus elastica) | 2 | 2/2 | 2/2 | 0/2 | 0/2 | 0/2 | 2/2 | 0/2 | 0/2 | 2/2 |
| Houseplant (Monstera adansonii) | 2 | 2/2 | 2/2 | 1/2 | 0/2 | 0/2 | 2/2 | 0/2 | 0/2 | 2/2 |
| Houseplant (Pilea peperomioides) | 2 | 2/2 | 2/2 | 1/2 | 0/2 | 0/2 | 2/2 | 0/2 | 0/2 | 2/2 |
| Lettuce (Amaranthus tricolor) | 2 | 2/2 | 2/2 | 1/2 | 0/2 | 2/2 | 2/2 | 0/2 | 0/2 | 2/2 |
| Lettuce (Diplotaxis tenuifolia) | 2 | 2/2 | 2/2 | 2/2 | 0/2 | 2/2 | 2/2 | 0/2 | 0/2 | 2/2 |
| Lettuce (Eruca sativa) | 2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 0/2 | 2/2 |
| Lettuce (Nasturtium officinale) | 2 | 2/2 | 2/2 | 2/2 | 0/2 | 2/2 | 2/2 | 0/2 | 0/2 | 2/2 |
| Lettuce (Rumex acetosa) | 2 | 2/2 | 2/2 | 1/2 | 0/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 |
| Lettuce (Rumex sanguineus) | 2 | 2/2 | 2/2 | 1/2 | 0/2 | 2/2 | 2/2 | 0/2 | 0/2 | 2/2 |
| Lettuce (Spinacia oleracea) | 2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 |
| Microgreen (Amaranthus cruentus) | 2 | 2/2 | 2/2 | 1/2 | 0/2 | 2/2 | 2/2 | 1/2 | 0/2 | 2/2 |

## Core crop review list

This lists all 153 crops independently of variety counts. A check indicates
a value supported by two URLs in the generated supplement. A dash indicates
no qualifying value. Manual review of the cited publications remains open.

| Crop | Spacing | Maturity | Sun | Water | Frost | Family | Monthly windows |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Amaranth | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| Anise Hyssop | — | — | ✓ | ✓ | ✓ | ✓ | — |
| Annual Ryegrass | — | — | ✓ | ✓ | ✓ | ✓ | — |
| Apple | — | — | ✓ | ✓ | ✓ | ✓ | — |
| Apricot | — | — | ✓ | — | ✓ | ✓ | — |
| Globe artichoke | ✓ | ✓ | ✓ | ✓ | — | ✓ | — |
| Arugula | ✓ | ✓ | ✓ | ✓ | — | ✓ | — |
| Asparagus | ✓ | — | ✓ | ✓ | ✓ | — | — |
| Basil | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| Bush Bean | ✓ | ✓ | ✓ | — | ✓ | ✓ | — |
| Pole Bean | ✓ | — | ✓ | — | ✓ | ✓ | — |
| Bee Balm | — | — | ✓ | ✓ | ✓ | ✓ | — |
| Beet | ✓ | ✓ | ✓ | ✓ | — | ✓ | — |
| Bitter melon | — | — | — | — | ✓ | — | — |
| Blackberry | ✓ | — | ✓ | ✓ | ✓ | ✓ | — |
| Blueberry | ✓ | — | ✓ | ✓ | ✓ | ✓ | — |
| Bok choy | ✓ | — | ✓ | ✓ | — | ✓ | — |
| Borage | ✓ | — | ✓ | ✓ | — | ✓ | — |
| Bottle gourd | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| Broccoli | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| Brussels sprout | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| Buckwheat | — | ✓ | — | ✓ | ✓ | ✓ | — |
| Cabbage | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| Calendula | — | — | ✓ | ✓ | ✓ | ✓ | — |
| Carrot | ✓ | ✓ | ✓ | ✓ | — | ✓ | — |
| Catnip | — | — | ✓ | ✓ | ✓ | ✓ | — |
| Cauliflower | ✓ | ✓ | ✓ | ✓ | — | ✓ | — |
| Celeriac | ✓ | ✓ | ✓ | ✓ | — | ✓ | — |
| Celery | ✓ | ✓ | ✓ | ✓ | — | ✓ | — |
| Celosia | ✓ | — | ✓ | ✓ | ✓ | ✓ | — |
| Cereal Rye | — | — | — | ✓ | ✓ | — | — |
| German Chamomile | ✓ | — | ✓ | ✓ | — | ✓ | — |
| Swiss Chard | ✓ | ✓ | ✓ | ✓ | — | ✓ | — |
| Chayote | ✓ | — | ✓ | ✓ | ✓ | — | — |
| Cherry | ✓ | — | ✓ | — | ✓ | ✓ | — |
| Chervil | — | — | ✓ | ✓ | ✓ | ✓ | — |
| Chickpea | — | — | — | ✓ | — | — | — |
| Chive | ✓ | — | ✓ | ✓ | ✓ | ✓ | — |
| Cilantro | ✓ | — | ✓ | ✓ | — | ✓ | — |
| Collard | ✓ | — | ✓ | ✓ | ✓ | ✓ | — |
| Sweet Corn | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| Cornflower | ✓ | — | ✓ | — | ✓ | ✓ | — |
| Cosmos | ✓ | — | ✓ | ✓ | ✓ | ✓ | — |
| Cowpea | ✓ | ✓ | — | ✓ | ✓ | ✓ | — |
| Crimson Clover | ✓ | — | — | ✓ | ✓ | ✓ | — |
| Cucamelon | — | ✓ | — | ✓ | ✓ | ✓ | — |
| Cucumber | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| Currant | ✓ | — | ✓ | ✓ | ✓ | — | — |
| Dill | ✓ | — | ✓ | ✓ | — | ✓ | — |
| Purple Coneflower | — | — | ✓ | ✓ | ✓ | ✓ | — |
| Edamame | ✓ | ✓ | ✓ | — | ✓ | ✓ | — |
| Eggplant | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| American Elderberry | ✓ | — | ✓ | ✓ | ✓ | — | — |
| Endive | ✓ | — | — | — | — | ✓ | — |
| Fava bean | ✓ | ✓ | — | — | ✓ | ✓ | — |
| Fennel | ✓ | ✓ | ✓ | ✓ | — | ✓ | — |
| Feverfew | — | — | ✓ | ✓ | ✓ | ✓ | — |
| Fig | — | — | ✓ | ✓ | ✓ | ✓ | — |
| Flax | — | ✓ | — | — | — | — | — |
| French marigold | ✓ | — | ✓ | ✓ | — | ✓ | — |
| Garlic | ✓ | — | ✓ | ✓ | — | ✓ | — |
| Goji Berry | ✓ | — | ✓ | ✓ | ✓ | ✓ | — |
| Gooseberry | ✓ | — | ✓ | ✓ | — | — | — |
| Grape | ✓ | — | ✓ | ✓ | ✓ | — | — |
| Grapefruit | — | — | ✓ | ✓ | ✓ | — | — |
| Ground cherry | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| Hairy vetch | ✓ | — | — | ✓ | ✓ | ✓ | — |
| Honeyberry | — | — | ✓ | ✓ | ✓ | ✓ | — |
| Horseradish | ✓ | — | ✓ | ✓ | ✓ | — | — |
| Kale | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| Kiwi | ✓ | — | ✓ | ✓ | ✓ | — | — |
| Kohlrabi | ✓ | ✓ | ✓ | ✓ | — | ✓ | — |
| English Lavender | — | — | ✓ | ✓ | ✓ | ✓ | — |
| Leek | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| Lemon | — | — | ✓ | ✓ | ✓ | — | — |
| Lemon Balm | ✓ | — | ✓ | ✓ | ✓ | ✓ | — |
| Lemongrass | ✓ | — | ✓ | ✓ | ✓ | ✓ | — |
| Lentil | — | — | — | ✓ | — | — | — |
| Head Lettuce | ✓ | ✓ | ✓ | ✓ | — | ✓ | — |
| Leaf Lettuce | ✓ | — | ✓ | ✓ | — | ✓ | — |
| Lima bean | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| Lime | — | — | ✓ | ✓ | ✓ | — | — |
| Lovage | — | — | ✓ | ✓ | ✓ | ✓ | — |
| Luffa | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| Mâche | ✓ | — | ✓ | ✓ | ✓ | — | — |
| Malabar spinach | ✓ | — | ✓ | ✓ | ✓ | ✓ | — |
| Mandarin | ✓ | — | ✓ | ✓ | ✓ | — | — |
| African marigold | ✓ | — | ✓ | ✓ | ✓ | ✓ | — |
| Sweet Marjoram | ✓ | — | ✓ | ✓ | ✓ | ✓ | — |
| Melon | ✓ | — | ✓ | ✓ | ✓ | ✓ | — |
| Mint | — | — | ✓ | ✓ | ✓ | ✓ | — |
| Mizuna | — | — | ✓ | ✓ | ✓ | ✓ | — |
| Mulberry | — | — | ✓ | — | ✓ | — | — |
| Mustard | ✓ | — | ✓ | ✓ | — | ✓ | — |
| Nasturtium | ✓ | — | ✓ | ✓ | ✓ | ✓ | — |
| New Zealand spinach | ✓ | — | — | ✓ | ✓ | — | — |
| Oat | ✓ | — | — | — | ✓ | — | — |
| Okra | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| Onion | ✓ | ✓ | ✓ | ✓ | — | ✓ | — |
| Orach | ✓ | ✓ | — | — | — | ✓ | — |
| Orange | ✓ | — | ✓ | ✓ | ✓ | — | — |
| Oregano | ✓ | — | ✓ | ✓ | ✓ | ✓ | — |
| Parsley | ✓ | — | ✓ | ✓ | ✓ | ✓ | — |
| Parsnip | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| Peach | ✓ | — | ✓ | — | ✓ | ✓ | — |
| Peanut | ✓ | ✓ | ✓ | ✓ | ✓ | — | — |
| European Pear | ✓ | — | ✓ | ✓ | ✓ | ✓ | — |
| Pea | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| Pepper | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| Persimmon | — | — | ✓ | ✓ | ✓ | — | — |
| Petunia | ✓ | — | ✓ | ✓ | ✓ | ✓ | — |
| Plum | ✓ | — | ✓ | ✓ | ✓ | ✓ | — |
| Pomegranate | — | — | ✓ | ✓ | — | — | — |
| Potato | ✓ | ✓ | ✓ | ✓ | — | ✓ | — |
| Pumpkin | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| Quinoa | — | ✓ | ✓ | ✓ | — | — | — |
| Radicchio | ✓ | ✓ | ✓ | — | ✓ | ✓ | — |
| Radish | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| Red Raspberry | ✓ | — | ✓ | ✓ | ✓ | ✓ | — |
| Rhubarb | ✓ | — | ✓ | ✓ | ✓ | — | — |
| Rosemary | — | — | ✓ | ✓ | ✓ | ✓ | — |
| Runner bean | — | — | ✓ | ✓ | ✓ | ✓ | — |
| Rutabaga | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| Sage | ✓ | — | ✓ | ✓ | ✓ | ✓ | — |
| Salvia | — | — | ✓ | ✓ | ✓ | ✓ | — |
| Scallion | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| Sesame | — | ✓ | — | ✓ | ✓ | — | — |
| Shallot | ✓ | — | ✓ | — | ✓ | ✓ | — |
| Shiso | — | — | ✓ | ✓ | ✓ | ✓ | — |
| Snapdragon | ✓ | — | ✓ | ✓ | — | — | — |
| Sorghum | — | — | — | ✓ | ✓ | ✓ | — |
| Sorrel | — | — | ✓ | ✓ | ✓ | ✓ | — |
| Spinach | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| Summer Squash | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| Winter Squash | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| Strawberry | ✓ | — | ✓ | ✓ | ✓ | ✓ | — |
| Summer Savory | — | — | ✓ | — | — | ✓ | — |
| Sunchoke | ✓ | — | ✓ | ✓ | ✓ | ✓ | — |
| Sunflower | — | — | ✓ | ✓ | — | ✓ | — |
| Sweet alyssum | — | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| Sweet pea | ✓ | — | ✓ | — | — | ✓ | — |
| Sweet potato | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| French Tarragon | ✓ | — | ✓ | ✓ | ✓ | ✓ | — |
| Tatsoi | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| Thyme | ✓ | — | ✓ | ✓ | ✓ | ✓ | — |
| Tomatillo | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| Tomato | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| Turnip | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| Watermelon | ✓ | — | ✓ | ✓ | ✓ | ✓ | — |
| Wax gourd | — | — | — | — | ✓ | — | — |
| Winter Savory | ✓ | — | ✓ | ✓ | ✓ | ✓ | — |
| Yarrow | ✓ | — | ✓ | ✓ | ✓ | ✓ | — |
| Zinnia | ✓ | — | ✓ | ✓ | ✓ | ✓ | — |

## Rotation family cross-check

Required crop groups are matched against scientific family names. Matching uses
catalog names and categories to identify relevant entries, then checks the
family from the USDA PLANTS snapshot and cited Kew WCVP corrections. This is a
source cross-check; no owner confirmation is represented as received.

| Family | Matched entries | Entries missing/incorrect |
| --- | ---: | ---: |
| Solanaceae | 205/205 | 0 |
| Brassicaceae | 153/153 | 0 |
| Cucurbitaceae | 131/131 | 0 |
| Fabaceae | 121/121 | 0 |
| Amaryllidaceae | 52/52 | 0 |
| Apiaceae | 43/43 | 0 |
| Amaranthaceae | 20/20 | 0 |
| Asteraceae | 168/168 | 0 |

All identified entries in the required groups have a matching family.

## Enrichment notes

- Missing plant spacing and days-to-maturity facts may be recoverable from the
  variety-specific breeder and extension citations already in `sources.csv`.
- Water, soil type, and pH can use those same cited care pages when the existing
  supplement does not provide a value. A supplement is accepted only when the
  source explicitly states the field.
- The source has no row-spacing or direct frost-tolerance column. Hardiness zone
  range is not converted into frost tolerance. Those values remain missing
  unless a cited source explicitly provides them.
- Indoor sow timing is extracted only when `sowing_method` explicitly says to
  start indoors a stated number of weeks before last frost. A stated range is
  recorded as a derived midpoint.
- Container suitability is mapped from the raw boolean when present. A blank
  source flag stays unknown; suitability is not inferred from plant size.
- Family values come from the USDA PLANTS taxonomy snapshot with cited Kew WCVP
  updates for selected taxonomy changes. Every matched genus is marked for
  owner review in `packages/catalog/data/genus-family-map.csv`; unmatched genera
  stay null.
- Companion relations resolve to a plant only on a unique exact name match.
  Ambiguous or unmatched names are retained as terms and listed below.
- Core crop values are sourced from GardenTrack's CC BY 4.0 crop file and
  per-field provenance. Family requires matching GardenTrack and genus-map evidence.
  Variety spacing and maturity take precedence when present.
  Hardiness ranges are not planting windows. The core supplement has no
  two-source monthly windows, so those stay absent. Calendars use variety data. The builder requires at least two distinct source URLs
  for every included value. A pair of URLs does not establish manual review.
  One-source and uncited values are excluded. Ranges stored in SproutScout's single-number fields use a derived
  midpoint. See `data/core-crops.yml` for each crop and field's URLs.
- Care and agronomy values stay blank when cited sources do not substantiate
  them. See `data/source/ATTRIBUTION.md` for source attribution.

## Normalization issues

No rows were skipped and no care-override ID/slug mismatches were found.


## Unresolved companion names

| Name | Rows |
| --- | ---: |
| Marigolds | 1128 |
| Nasturtiums | 994 |
| Fennel | 859 |
| Chives | 608 |
| Carrots | 594 |
| Lettuce | 514 |
| Sunflowers | 485 |
| Eucalyptus | 469 |
| Tomatoes | 419 |
| Basil | 406 |
| Parsley | 389 |
| Garlic | 382 |
| Radishes | 374 |
| Cosmos | 364 |
| Dill | 342 |
| Sweet Alyssum | 338 |
| Marigold | 327 |
| Brassicas | 309 |
| Corn | 306 |
| Catmint | 298 |
| Oregano | 296 |
| Onions | 262 |
| Beans | 251 |
| Nasturtium | 245 |
| Mint | 229 |
| Petunias | 210 |
| Zinnia | 203 |
| Ferns | 172 |
| Black Walnut Trees | 154 |
| Peppers | 154 |
| Strawberries | 154 |
| Impatiens | 145 |
| Astilbe | 140 |
| Hostas | 120 |
| Cucumber | 118 |
| Thyme | 118 |
| Yarrow | 118 |
| Zinnias | 116 |
| Sage | 109 |
| Potatoes | 107 |
| Comfrey | 100 |
| Peas | 96 |
| Pole Beans | 94 |
| Large Trees | 84 |
| Roses | 83 |
| Clematis | 82 |
| Alyssum | 81 |
| Pine Trees | 80 |
| Black-Eyed Susan | 77 |
| Sunflower | 77 |
| Alliums | 70 |
| Sedum | 68 |
| Salvia | 64 |
| Calendula | 63 |
| Tomato | 62 |
| Heuchera | 60 |
| Squash | 60 |
| Clover | 59 |
| Cucumbers | 58 |
| Bush Beans | 53 |
| Caladium | 50 |
| Crown Vetch | 47 |
| Tansy | 47 |
| Aromatic Herbs | 40 |
| Little Bluestem Grass | 40 |
| Potato | 39 |
| Rhododendron | 39 |
| Autumn Olive | 36 |
| Philodendron | 35 |
| Azalea | 34 |
| Cleome | 33 |
| Tree of Heaven | 33 |
| Chamomile | 30 |
| Russian Sage | 30 |
| Allium | 29 |
| Gladiolus | 29 |
| Ornamental grasses | 29 |
| Walnut Trees | 29 |
| Echeveria | 28 |
| Elderberry | 26 |
| Lobelia | 25 |
| Melons | 25 |
| Azaleas | 24 |
| Aromatic herbs (strong) | 23 |
| Begonias | 21 |
| Eggplant | 20 |
| Goldenrod | 20 |
| Tall Fescue | 20 |
| White Clover | 20 |
| Prairie Dropseed | 19 |
| Trillium | 19 |
| Camellia | 18 |
| Aromatic herbs (Sage) | 17 |
| Black Walnut Tree | 17 |
| Daffodils | 17 |
| Geraniums | 17 |
| Sedum varieties | 17 |
| Cactus | 16 |
| Echinacea | 16 |
| Lungwort | 16 |

Showing the 100 most frequent of 602 unresolved names.
