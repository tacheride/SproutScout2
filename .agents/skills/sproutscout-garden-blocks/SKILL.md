---
name: sproutscout-garden-blocks
description: Add or revise searchable SproutScout Garden Block recipes, seasonal sequencing, block fit checks and assignment behavior.
---

# Expand Garden Blocks

Read [Garden Blocks](../../../docs/garden-blocks.md). Start in `apps/web/src/garden/blockPlans.ts`. For recipe-only work, keep the existing scheduling and storage model.

1. Check proposed slugs in the generated standard catalog. Confirm each is a variety with positive spacing and maturity. Check sowing method, family, sun, frost guidance, indoor lead time and size. Verify any optional private enrichment separately so shared recipes work on a fresh clone.
2. Give each plan a stable unique ID, searchable name, minimum width in centimeters, three matching seasonal labels and rounds, and one actionable note. Preserve IDs used by saved assignments. Check summer warmth assumptions, especially for cool-season replacements. Avoid promising continuous harvest when intervals leave gaps.
3. Use `sequence` and `previewBlock` to verify the growing window, picking time, spacing-based quantity, occupancy and frost limits. Indoor starts may overlap a preceding crop. Soil occupancy may not. Keep family rotation warnings advisory. Check narrow strips and pots when advertised.
4. Extend `apps/web/src/garden/blockPlans.test.ts` fixtures from actual catalog facts. Unit tests run before catalog generation. Check a viable season plus a short season or undersized block. Update the plan table and affected counts in `tests/e2e/blocks.spec.ts` and project guidance.
5. Exercise search by plan, crop and variety, including zero results. Verify assignment, seasonal views, reload, change or clear, undo and Calendar. For storage changes inspect `blockBatch.ts` and `blockGeometry.ts`. Preserve all three plantings and linked tasks as one history action.

Report new sequences, practical width or season constraints, and which catalog profiles were tested.
