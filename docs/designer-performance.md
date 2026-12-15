# Bed designer performance benchmark

Run `tests/e2e/garden-performance.spec.ts` with the isolated Playwright Chromium project using `pnpm test:e2e --project=chromium-performance`. The full local check runs the benchmark before starting functional workers to avoid CPU contention. The test fixes the viewport at 390 × 844, applies Chromium's 4× CPU throttle, completes onboarding, then seeds the resulting IndexedDB bed with 300 `plantings` rows for `cherokee-purple` and 1,000 linked manual tasks. IDs are valid deterministic ULIDs; the 30 × 40 ft rectangle has planting dates from 2020 through 2040.

The timer starts only after the seeded bed is open, all 300 `.soil [data-plant]` markers are present, and the view has been zoomed. During the two-second sample, repeated native mouse drags pan the bed. `requestAnimationFrame` counts delivered frames and observes the actual SVG group transform; the test reports FPS and asserts at least 55 FPS and changing transforms. Onboarding, seeding and initial render are outside the measured interval.

This benchmark requires the designer to render plantings as `[data-plant]` markers inside `.soil`. If that prerequisite is absent, the marker-count assertion fails before timing; it does not substitute synthetic DOM nodes.
