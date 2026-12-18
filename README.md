# SproutScout

SproutScout is a mobile-first home garden planner. The app includes an offline plant library and local care overrides. Garden and planning screens are prototypes. The staged product plan is in
[SproutScout 2.0 — Agent Build Handoff.md](SproutScout%202.0%20%E2%80%94%20Agent%20Build%20Handoff.md).

## Map first

Use **Add area → Bed style** to choose a raised or ground bed. The first bed in setup and existing beds default to raised. To change a bed, select it and use **Edit layout → Edit**. Raised beds have timber frames and ground beds have dotted soil edges. Both use the same planting and spacing rules.

The yard shows crops at their planting positions. Faded plants are outside the selected date's growing window. Select an area to see its name and crops below or beside the map. **Add area** offers one-tap placement for a tree, path, structure or pot. In **Edit layout**, drag anywhere on an object to move it. Use **−** and **+** to resize or **Edit** for precise measurements.

**Growing areas** fits beds and pots. **Whole yard** also includes paths, structures and trees. Placing a landscape object opens the wide view for editing. Finish editing to return to the growing areas.

Select an area in **Garden** and use **Open bed** or **Open area** below the map. The date button expands the shared yard and bed timeline. **Edit layout** unlocks dragging, step controls, rotation and area editing. **Today** shows up to three due or overdue items. Matching tasks for the same crop, area and date show a remaining count. Tap the circle to complete one task, or tap its title to review it in Plan.

Use **Plants** to search the catalog. The result count shows how many entries match. Remove the zone chip or choose **Show all** to broaden results. Select a planting location from a plant with spacing and maturity data. The bed editor opens with that plant selected.

**More** contains profile settings, catalog attribution and offline readiness. A phone on a plain HTTP network address needs trusted HTTPS for service worker installation. Garden data is browser- and origin-specific. Changing protocol, host or port does not transfer a garden.

To refresh app icons after changing the supplied logo, run `node scripts/render-pwa-icons.mjs` from the repository root with Playwright Chromium installed. The icon frame uses the compass mark in `examples/00_sprout_scout_logo.jpg`.

## Calendar

Open **Plan → Calendar** to see four months of plantings and garden tasks. Filter by the task types scheduled in those months. Expand a crop to see growing dates and tasks, then select a task to read notes or reschedule it. **Up next** opens the first unfinished task due today or later in the filtered view.

The season calendar and Tasks show zone windows where available alongside due dates. For **Transplant**, seed starting uses an explicit indoor date first, then the spring frost date and crop offset. If neither gives a date, the app can schedule an opening reminder on the first day of the zone's indoor window. Hardening runs from seven days before transplant through the preceding day. **Direct sow** skips indoor starting and hardening. An expanded season card can include earlier preparation tasks outside the displayed months.

Use **Calendar views and tools** in the plan header to switch to Month, Week, Agenda or Bed timeline, export the calendar or access history.

## Succession planting and rotation

Open a bed, tap **Choose a plant**, select a crop and choose **Plan succession** for direct sowing or transplanting. Set a first planting date, interval and up to 12 rounds. Preview the numbered locations and dates before applying. Skipped rounds are excluded. One undo removes the whole series and its generated tasks. When no harvest duration is available, the planner assumes 14 days after maturity. A frost warning means the crop tolerance or garden dates are incomplete.

Open a bed and expand **Crop rotation** below **Choose a plant** to see family history for the selected year. The placement preview and expanded inspector link to earlier plantings from the same family in the previous three calendar years. These warnings do not prevent placement.

The server has a forecast service for future frost checks. It does not poll or send notifications. When called, it uses garden coordinates and caches each Open-Meteo request attempt for three hours. Set `WEATHER_ENABLED=false` to disable it.

## Run locally

Use Node.js 26 LTS and pnpm 11.25.0, then run:

```sh
pnpm install
pnpm dev
```

Open the local URL printed by Vite. The command builds the catalog and starts both Vite and the API. Vite proxies /api and /healthz to 127.0.0.1 on port 3001. The development database defaults to data/dev. Visit Plants online and wait for the plant count before testing offline access with a production build.

To build the web app and server workspace:

```sh
pnpm build
```

## Local verification

Install browser binaries once, then run the local checks.

```sh
pnpm exec playwright install chromium webkit
pnpm check
```

The checks cover source integrity, lint, TypeScript, tests and coverage, production builds, size budgets and Chromium and WebKit at 390 × 844. The screenshot baselines in tests/e2e/snapshots were captured on Windows. Review differences before intentionally updating baselines with `pnpm test:e2e --update-snapshots`.

See [catalog coverage](docs/catalog-coverage.md), [data decisions](docs/decisions/catalog-source-policy.md), [Docker](docs/docker.md) and [deployment](docs/deploy.md).

## Workspace

- `apps/web` — Vite web app
- `apps/server` — Node server workspace
- `packages/local-db` — IndexedDB catalog, household edits and outbox
- `packages/shared` — shared types and schemas
- `packages/core` — pure garden domain logic
- `packages/ui` — shared interface components and tokens
- `packages/catalog` — plant data pipeline
- `examples` — supplied design references

The workspace foundation and stack pins are documented in [docs/stack.md](docs/stack.md).
