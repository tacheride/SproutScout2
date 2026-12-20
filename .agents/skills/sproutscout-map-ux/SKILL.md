---
name: sproutscout-map-ux
description: Design, prototype or review SproutScout’s map-first mobile experience, including bed editing, touch gestures, task detail and design-to-implementation checks.
---

# Preserve the map-first experience

Start with [Map first](../../../README.md#map-first) and the relevant [designer checks](../../../docs/phase-2.md). Identify the exact screen, entry point and action. Add area and initial garden setup have different responsibilities.

## When asked for a mockup

Use the supplied reference to understand hierarchy and interaction. Use real SproutScout task actions, plant names and existing branding. Show the important state change, such as selecting a bed or switching seasons. Hand off the visual for review when requested. Keep implementation and deployment separate from a mockup request.

## When implementing or reviewing

- Compare the actual screen with the accepted design. Check icons, readable hierarchy, reachable primary actions and the detail revealed on selection. Keep the map legible when beds touch. Show planting locations and selected-area information without labels obscuring crops.
- Fit growing areas by default. Test a large structure near a small bed and retain a whole-yard option. Landscape objects should be quick to place. Drag to move, resize through controls, and retain precise editing. Try dragging a small pot or tree.
- In Plan, keep dates and summaries readable, make task details easy to open and use actions that actually exist. Preserve date context through navigation.
- Check the relevant flow on narrow mobile and desktop. Verify touch, keyboard alternatives, contrast, focus, overflow and navigation clearance. For LAN-only failures, reproduce the origin and secure-context conditions before suggesting a data reset. Protect the original browser profile.

Select relevant specs under `tests/e2e/` such as `garden.spec.ts`, `gallery.spec.ts`, `timeline.spec.ts` and `plan.spec.ts`. For canvas changes consult [designer performance](../../../docs/designer-performance.md). Review changed screenshots before accepting baseline updates.
