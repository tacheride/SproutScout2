# SproutScout 2.0 — Agent Build Handoff

Dec 13, 2026 · @Matt

This is the complete brief for building SproutScout 2.0, a household garden planner shipped as one Docker container. Read sections 1 to 7 before writing code, then execute the task list in section 11 in order.

## 1. How to use this document

- **Starting point.** You are building from scratch in an empty repository. No prior application code exists. Everything you need is in this document and the pinned plant dataset; section 14 collects the key constants in one place.
- **Execution order.** Do tasks in ID order (P0-01, P0-02, and so on) unless a task says otherwise. Every task has a **Do** list and a **Done when** list. A task is finished only when each Done-when item is demonstrably true (a passing test, command output, or a screenshot at 390 by 844 pixels) and CI is green.
- **Never invent data.** Unknown plant values stay null and display as Not listed. No defaults that look like facts.
- **Version policy.** Library versions in your memory may be out of date. At the start of P0-01, look up the current stable release of every dependency named in section 3, prefer releases at least 14 days old, pin exact versions in the lockfile, and record them in docs/stack.md.
- **Working agreements.** One branch per task, named by task ID. Small commits with conventional messages. Tests are written with the code, not after. Never disable lint rules, skip hooks, or use the any type.
- **Report after every task:** the task ID, what changed, how it was verified, and any deviation from this document with the reason.
- **When blocked or unsure.** Follow section 15. Do not guess at product decisions; ask.

## 2. Product and fixed decisions

These are settled. Do not revisit them without asking.

- **Audience:** one household (family members), no public sign-up.
- **Units:** imperial display (feet, inches, degrees Fahrenheit, pounds and ounces). Everything is stored in metric: centimeters, grams, degrees Celsius.
- **Deployment:** Docker on a small NAS, one container, one mounted data volume, x86 and ARM images. Target under 256 MB of memory at idle.
- **Platform:** an installable PWA. No native apps.
- **Offline-first:** every screen works with no connection. Changes save locally and sync later.
- **HTTPS is required** for installing the PWA, service workers and push notifications (localhost is exempt). The app container serves plain HTTP; TLS comes from the NAS reverse proxy or a private network such as Tailscale. Document both in P0-10.
- **Must-have features:** visual bed designer, plant repository, task list, calendar.
- **First-release extras:** succession planner, weather and frost alerts, garden journal with photos, crop rotation checker, harvest and yield stats.
- **Deferred:** AI assistant, seed inventory, sharing and export links, irrigation zones. Keep a provider-agnostic interface file for the assistant (P6-05) but build nothing behind it.
- **No data migration.** Start with fresh data.
- **Attribution:** the plant catalog is based on the Wind River Greens Plant Variety Database, licensed CC BY 4.0. Show attribution in the plant detail page and the About screen, and keep the license file in data/source/.

## 3. Technology stack

- **Language and tooling:** TypeScript in strict mode everywhere, ES modules only, pnpm workspaces, Node (current active LTS), ESLint, Prettier, Husky or lefthook for pre-commit checks.
- **Web app:** React with Vite as a single-page PWA. Routing with TanStack Router. Server-side rendering is not used.
- **Styling and UI:** compiled Tailwind CSS, Radix UI primitives, the Vaul library for bottom sheets, lucide-react icons, @use-gesture/react for gestures.
- **Local data:** Dexie (IndexedDB) with dexie-react-hooks for live queries. Zustand for UI-only state. MiniSearch for offline plant search.
- **PWA:** vite-plugin-pwa (Workbox) with an app-shell precache and runtime caching for catalog and photos.
- **Server:** Hono on the Node adapter, Zod for validation, pino for logs.
- **Database:** SQLite through better-sqlite3 and Drizzle ORM, with migrations committed. Write-ahead logging on.
- **Auth:** email and password with scrypt from node:crypto (no native dependency), httpOnly same-site cookie sessions. Passkeys are optional and come after the first release.
- **Push:** the web-push library with VAPID keys generated on first start and stored in the database.
- **Weather:** Open-Meteo forecast API, cached server-side.
- **Dates:** date-fns. All calendar dates are YYYY-MM-DD strings in the garden timezone.
- **Testing:** Vitest, Testing Library, fast-check for property tests, Playwright with Chromium and WebKit mobile emulation.
- **Packaging:** one multi-stage Dockerfile that builds the web app and server, and runs a single Node process serving the API and the static PWA.

**Rejected on purpose:** Next.js (no server rendering needed), Postgres (too heavy for the NAS), Canvas or Konva rendering for the designer (SVG gives accessibility and simple hit-testing; the rendering layer must stay isolated so it can be swapped), and CRDT libraries (per-field last-writer-wins is enough for one household).

## 4. Repository layout and conventions

```
sproutscout/
  apps/web/            Vite React PWA
  apps/server/         Hono API, scheduler, CLI
  packages/core/       pure domain logic (no I/O, no React)
  packages/shared/     Zod schemas, TypeScript types, sync op types
  packages/catalog/    data pipeline: source dataset to shipped catalog
  packages/ui/         design system components and tokens
  data/source/         vendored dataset, LICENSE and ATTRIBUTION files
  docs/                stack.md, deploy.md, decisions/ (one markdown file per decision)
  Dockerfile  compose.yml  pnpm-workspace.yaml
```

- **Dependency direction:** apps depend on packages; packages/core depends only on packages/shared. Core must never import React, Dexie, Hono or Node APIs.
- **Units in names:** fields and variables carry the unit: spacingCm, weightG, minTempC. Convert only at display edges using core units functions.
- **IDs:** ULID strings generated on the client. **Timestamps:** ISO 8601 UTC strings. **Calendar dates:** YYYY-MM-DD.
- **Errors:** core functions return result objects, never throw for expected conditions.
- **Naming:** database tables are snake\_case plural; TypeScript properties are camelCase.
- **Docs:** every architectural decision that deviates from this document gets a short file in docs/decisions/.

## 5. Domain model

Every synced table has these columns: id (ULID), createdAt, updatedAt, deletedAt (null unless deleted, a tombstone), and on the server a clocks JSON map of field name to hybrid logical clock value. Never hard-delete synced rows.

- **households:** name, inviteCode.
- **users:** householdId, email (unique), displayName, passwordHash, role (owner or member), calendarToken (random, for the ICS feed).
- **gardens:** householdId, name, latitude, longitude, timezone (IANA), hardinessZone (text such as 7a), lastSpringFrost (MM-DD), firstFallFrost (MM-DD), frostAlertThresholdC (default 1).
- **areas:** gardenId, kind (bed, pot, path, structure, tree), name, shape (rect, circle, polygon), widthCm and heightCm (rect), diameterCm (circle), pointsCm (polygon, array of x and y relative to the area origin), xCm, yCm, rotationDeg (position on the yard map), sun (full, part\_sun, part\_shade, shade, unknown), notes.
- **plants (catalog, read-only, shipped with the app):** slug, kind (species or variety), parentId (variety to species), commonName, botanicalName, family, category (warm\_season, cool\_season, herb, flower, perennial), lifeCycle (annual, biennial, perennial, unknown), spacingCm, rowSpacingCm, daysToMaturity, sun, waterNeeds (low, moderate, high), soilType, soilPh, frostTolerant (true, false, null), sowIndoorWeeksBeforeFrost, usdaZoneMin, usdaZoneMax, zoneCalendars (per zone month windows), companions and antagonists (relation rows, see below), sources, license, and a quality map giving each field one of verified, source, derived or missing.
- **plant\_relations (catalog):** plantId, otherPlantId or otherTerm (a family or category word when no exact plant matches), relation (companion or antagonist), reason (short text, optional), source.
- **plant\_overrides (synced):** householdId, plantId, field, value. Overrides win over catalog values and are always labeled as yours.
- **plantings:** areaId, plantId, label, method (direct, transplant, perennial\_set), xCm and yCm (a point) or regionPointsCm (a filled region with a pattern), quantity, spacingCmOverride, sowIndoorDate, sowDate, transplantDate, harvestStart, harvestEnd, removeDate, status (planned, started, growing, harvesting, done, removed), successionGroupId, notes.
- **tasks:** gardenId, plantingId (optional), areaId (optional), type (seed\_start, harden\_off, plant, water, fertilize, prune, harvest, clear, inspect, bed\_prep, frost\_protect, other), title, notes, dueDate, completedAt, completedByUserId, snoozedUntil, source (generated, manual, recurring, weather), ruleKey (unique per planting for generated tasks), userEdited (boolean), recurrence (RRULE text, optional), assigneeUserId (optional).
- **journal\_entries:** gardenId, areaId, plantingId (all optional), date, text, harvestWeightG, photoIds (array).
- **photos:** householdId, width, height, bytes, path (server only). Originals are resized on upload (long edge 2048 pixels, plus a 400 pixel thumbnail).
- **Server-only tables:** sessions, ops (the sync log with a monotonic seq), push\_subscriptions, weather\_cache, settings.

## 6. Core library specification (packages/core)

All functions are pure and have table-driven tests. Geometry and scheduling also get property tests with fast-check.

### 6.1 Units

- Functions: cmToInches, inchesToCm, formatLength (returns feet and inches, such as 4 ft 2 in), parseLength (accepts 4'2, 50 in, 4.5 ft), cToF, fToC, gToLbOz, formatWeight.
- Round-trip property: parseLength(formatLength(x)) is within 0.5 cm of x.

### 6.2 Geometry

- Types: Point, Polygon, AreaShape.
- circleFitsInArea(area, center, radiusCm): true when the whole circle is inside the shape. Rectangle: radius to width minus radius. Circle: distance from center at most area radius minus radius. Polygon: the center is inside and its distance to every edge is at least the radius.
- fillRegion({ region, spacingCm, pattern, marginCm }): returns points. Grid pattern places points every spacingCm. Staggered pattern uses row pitch of spacingCm times 0.866 with alternate rows offset by half the spacing. Every point must satisfy circleFitsInArea.
- snapToGrid(point, stepCm).

### 6.3 Occupancy and placement checking

- occupancy(planting): the inclusive date interval from the start (transplantDate if set, otherwise sowDate) to the end (removeDate if set, otherwise harvestEnd). If either end is unknown, return null.
- Two plantings overlap in time when their intervals intersect. If either interval is null, treat them as overlapping and add a missingData note.
- checkPlacement({ area, plant, positionCm, interval, others }) returns { valid, outOfBounds, spacingOverlaps, antagonists, companions, rotationWarnings, missingData }.
- **Rules:** radius is spacingCm divided by 2. Spacing overlap when center distance is less than r1 plus r2 minus 1 cm. Relations are evaluated only when center distance is 66 cm (26 inches) or less. An antagonist match beats a companion match. If spacingCm is null the plant cannot be placed: valid is false and missingData includes spacingCm. If daysToMaturity is null and the planting has no harvestEnd, the planting cannot be scheduled.

### 6.4 Relations

- A relation matches another plant when its otherPlantId equals that plant, or when its otherTerm, normalized (lowercase, non-alphanumerics to spaces), appears as a whole-word phrase in the other plant's slug, common name, botanical name, family or category.
- Relations are symmetric: check both directions.

### 6.5 Task generation

generateTasks({ planting, plant, garden, year, existingTasks }) returns a diff of create, update and remove lists. It never changes a task that is completed or has userEdited set. Rules, with ruleKey in quotes:

- **seed\_start** (method transplant): due sowIndoorDate if set. Otherwise, if plant.sowIndoorWeeksBeforeFrost is known, due the garden last spring frost minus that many weeks. Skip when neither is available.
- **harden\_off** (transplant with transplantDate): 7 days before transplantDate.
- **plant:** sowDate for direct sowing, transplantDate for transplants, sowDate for perennial sets.
- **harvest:** harvestStart if set. Otherwise the plant date plus daysToMaturity if known, marked derived in the task notes. Skip if neither is known.
- **clear:** removeDate, otherwise harvestEnd. Annuals only.
- **inspect** (perennials): yearly, 14 days before the garden last spring frost.
- A task that cannot be generated because an input is missing produces a visible missing-data hint on the planting, never a guessed date.
- Regeneration is idempotent: generating twice with unchanged inputs yields an empty diff.

### 6.6 Rotation

- rotationWarnings(area, plant, interval, history, lookbackYears = 3): warn when the same plant family occupied the same area in any of the previous lookbackYears calendar years. Skip when the family is unknown. Severity is warn, never block.

### 6.7 Succession planner

- Input: plant, area, first start date, intervalDays, rounds (1 to 12), pattern, and the garden frost dates.
- For each round, start is firstStart plus round times intervalDays, and end is start plus daysToMaturity plus a harvest window (the catalog harvest window if known, otherwise 14 days, shown as an assumption).
- Find a position using a grid scan with 7.5 cm steps. Reject any candidate with outOfBounds, spacing overlap or antagonists. Prefer candidates with more companions, then lower y, then lower x.
- If frostTolerant is false, reject rounds that start before the last spring frost or end after the first fall frost. If frostTolerant is null, accept but flag the round as frost-unverified.
- Output a proposal listing each round with dates, position and flags, plus rounds that could not be placed with the reason. Applying a proposal creates all plantings and their tasks in one local transaction and can be undone as one step.

### 6.8 Frost evaluation

- evaluateFrost({ forecast, plantings, thresholdC }) returns plantings at risk when the forecast minimum in the next 48 hours is at or below thresholdC. Include plantings whose plant has frostTolerant false, and flag as assumed those with frostTolerant null in the warm\_season category.

### 6.9 Yield

- aggregateYield(journalEntries, plantings, groupBy) sums harvestWeightG by plant, area or year and returns grams; the UI formats to pounds and ounces.

## 7. Sync and API specification

### 7.1 Local-first write path

All writes in the web app go through one function, mutate(table, rowId, patch). It writes to Dexie in a transaction and appends an op to a local outbox in the same transaction. The UI reads only from Dexie. Build this in P1, before any screen needs it, even though the network half comes in P4.

### 7.2 Op format

```ts
type Op = {
  id: string;            // ULID, idempotency key
  deviceId: string;
  hlc: string;           // sortable: wallMsPadded:counterPadded:deviceId
  table: SyncedTable;
  rowId: string;
  kind: 'put' | 'patch' | 'delete';
  patch: Record<string, unknown>;
};
```

- **Server apply:** idempotent by op id. For each field in the patch, set it only if the op hlc is greater than the stored clock for that field. A delete sets deletedAt with its own clock; a later patch to a deleted row is stored but does not resurrect it unless it sets deletedAt to null with a greater clock.
- **Validation:** every op is validated with the Zod schema for its table and checked for household ownership. Rejected ops are returned with a reason, and the client marks them failed and shows a non-blocking notice.
- **HLC:** client clocks never move backwards; on receiving ops, advance the local clock to at least the max seen.

### 7.3 Endpoints

- **Auth:** POST /api/auth/register (first account creates the household; later accounts require the invite code), POST /api/auth/login, POST /api/auth/logout, GET /api/me.
- **Household:** POST /api/household/invite/rotate (owner only), GET /api/household/members.
- **Sync:** POST /api/sync/push with deviceId and ops, returning accepted ids and rejected items. GET /api/sync/pull with cursor and limit (default 500), returning ops, nextCursor and hasMore. GET /api/sync/stream as server-sent events announcing the latest cursor.
- **Catalog:** GET /api/catalog/version, GET /api/catalog/index (compact search index, ETag, gzip), GET /api/catalog/plants/:slug.
- **Photos:** POST /api/photos (multipart), GET /api/photos/:id with an optional w parameter for thumbnails.
- **Push:** POST /api/push/subscribe and DELETE /api/push/subscribe.
- **Calendar feed:** GET /api/ics/:calendarToken.ics (read-only feed of tasks and key planting dates).
- **Ops:** GET /healthz (no auth).

### 7.4 Sessions, rate limits and limits

- Cookies are httpOnly, same-site lax, and secure when the request arrives over HTTPS. Session lifetime 90 days, sliding.
- Rate limit login to 10 attempts per 15 minutes per IP and per email.
- Request body limit 1 MB, except photos at 15 MB.
- Push sends tasks due today at the household morning time (default 8:00 local), frost alerts as soon as detected, and at most one weather check per garden every 3 hours.

## 8. Frontend specification

### 8.1 App shell and routes

- **Bottom navigation, four tabs:** Garden, Plants, Plan, More. A floating action button sits above the nav and adds a plant or a task depending on the screen. The persistent time scrubber appears above the nav on the Garden tab only.
- **Routes:** /garden (yard map), /garden/area/:id (bed designer), /plants, /plants/:slug, /plan (tabs for Tasks and Calendar), /journal, /more (settings, household, notifications, about, attribution), /gallery (development only), /onboarding.
- **Layouts:** phone is a single pane with bottom sheets. At 768 pixels and wider, use two panes (map and details). At 1100 pixels and wider, use three panes (plants, map, inspector and tasks). The same components serve all three.
- **States every screen must handle:** loading (skeleton, never a blank page), empty (explains what to do next), error (retry), and offline (a small banner, with all local data still usable).
- **Onboarding:** create the local profile, then the garden (name, timezone, USDA zone, last spring frost, first fall frost, all typed in manually with helper text; do not bundle a ZIP lookup table in v1), then the first area.

### 8.2 Bed designer behavior

- **Coordinates:** centimeters, origin at the top-left of the area, y increasing downward. The SVG uses a viewBox in centimeters and a transform for pan and zoom.
- **Rendering stack, bottom to top:** area shape, grid (minor line every 6 in, major every 12 in with labels in feet), sun or companion layer, spacing circles, plant icons and labels, conflict badges, reticle or drag readout. Each layer is its own memoized component. Rendering code lives in one module so it can be replaced.
- **Time:** the scrubber date decides which plantings are active (inside their occupancy interval). Inactive plantings render ghosted if the Ghost setting is on. Perennials render dimmed when dormant.
- **Minimum touch target** is 44 CSS pixels regardless of zoom: add an invisible hit circle of at least 22 pixels radius.

| Gesture | Result | Button alternative |
| --- | --- | --- |
| Pinch with two fingers | Zoom 1 to 8 times | Plus and minus buttons |
| Drag on empty soil | Pan when zoomed in | Pan arrows in the view menu |
| Double-tap on empty soil | Zoom in one step | Plus button |
| Tap a plant | Select it and open the inspector at peek height | Select from the list view |
| Press and hold a plant for 250 ms | Pick it up, with a short vibration where supported | Move with the nudge pad |
| Drag while picked up | Move with a 3 inch snap, magnified readout shows the position and any conflict | Nudge pad steps of 3 inches |
| Tap empty soil in placement mode | Move the reticle to that point | Nudge pad |
| Swipe the inspector sheet up or down | Change snap point (peek, half, full) | Expand button |

- **Inspector sheet contents.** Peek: plant name and emoji, date range, a conflict chip, Copy and Remove. Half: date steppers (minus or plus one day and one week), method, quantity, notes, generated tasks for this planting with their dates. Full: plant details, companions and antagonists present nearby with reasons.
- **Remove** is a soft delete with an Undo toast lasting 6 seconds. Undo and redo exist for every edit (P2-11).
- **Conflict feedback** uses an icon and a text label as well as color: a check for good, a warning triangle for crowded, a cross for antagonist, plus a rotation note when relevant. Provide a list view of plantings in the area as the accessible alternative to the canvas.
- **Performance budget:** panning with 300 plantings stays at or above 55 frames per second under 4 times CPU throttling, and a drag response stays under 100 ms.

### 8.3 Plant repository screens

- Cards show two lines: name and life cycle on the first, and spacing, days to maturity and zone fit on the second. Everything else is on the detail page.
- Filters: category, Fits my zone (the plant has a calendar for the garden zone, or is a perennial whose zone range includes it), Placeable now (spacing and maturity are both known), and sun.
- The detail page shows each care field with its quality badge (verified, source, derived, yours, not listed), the zone calendar for the garden zone, companions and antagonists with reasons, source links, and the CC BY 4.0 attribution.
- A plant that cannot be placed shows exactly which fields are missing and a button to supply them as an override.

### 8.4 Plan tab

- **Tasks:** groups Overdue, Today, This week and Later, with filters for area and type. Swipe right to complete, swipe left to snooze a day, with button equivalents. Long-press enters multi-select. Completing a harvest task offers an optional weight and photo, which creates a journal entry.
- **Calendar:** Month, Week and Agenda views, plus a Bed timeline (occupancy by area across the chosen year). Frost dates appear as markers. Tapping an item opens its planting in the designer. Rescheduling on a phone uses a date picker and steppers; drag rescheduling is for tablet and desktop only.
- **Edit propagation:** changing a planting date shows a diff of its generated tasks (will move, will be added, will be removed) and asks for confirmation.

### 8.5 Journal and More

- **Journal:** a reverse-chronological timeline with photo thumbnails, filterable by area or planting, with a quick-add entry that opens the camera.
- **More:** units, theme (system, dark, light), notification settings (morning task time, frost alerts and threshold in degrees Fahrenheit), household members and invite code, the calendar feed address, storage usage, About with attribution, and Export my data (a JSON download).

## 9. Design system

- **Theme.** Dark is the default. Colors as CSS variables on the root, with a light theme for system light preference and a manual override attribute. Dark values: background #0e1310, surface #171f1a, border #292f2b, text #eef2ef, muted text #9aa59d, accent #34d399, warning #fbbf24, danger #fb7185. Choose light values that meet the contrast rules below.
- **Spacing and shape:** 4 px base scale, radii 8, 12 and 18 px, sheets round only their top corners at 18 px.
- **Type:** system font stack. Sizes 12, 14, 16, 20 and 24 px. Body text on mobile is 14 px or larger, and nothing is smaller than 12 px.
- **Targets and motion:** minimum tap target 44 by 44 px. Motion lasts 150 to 220 ms and is disabled when the user prefers reduced motion.
- **Accessibility:** WCAG AA contrast, visible focus rings, status never conveyed by color alone, labels for every map object, full keyboard operation on desktop, and respect for safe-area insets at the top and bottom.
- **Required components** (in packages/ui, each with a gallery entry and tests): Button, IconButton, Chip, Card, Sheet with snap points, Toast with action, Stepper, SegmentedControl, Tabs, TextField, Select, Switch, DatePicker, EmptyState, Skeleton, ListRow with swipe actions, QualityBadge.

## 10. Plant data pipeline (packages/catalog)

- **Source files** (in data/source/, pinned to commit 06c4ba1dab8dc3e65a4daf933da48da7dc1d1261): varieties.csv, planting\_calendar.csv, companion\_plants.csv, sources.csv, and care-overrides.csv. About 1,972 variety records.
- **Variety fields used:** id, name, slug, scientific\_name, category, growing\_season, plant\_spacing, days\_to\_harvest, sowing\_method, sun\_requirement, water\_requirement, soil\_type, soil\_ph, usda\_zone\_min, usda\_zone\_max, description, url.
- **Calendar fields:** variety\_id, usda\_zone, indoor\_sow\_start and end, outdoor\_transplant\_start and end, direct\_sow\_start and end, harvest\_start and end (month names).
- **Parsing rules:** read quoted fields, escaped quotes, embedded newlines, a leading byte order mark and CRLF. Spacing text in inches, feet or centimeters converts to centimeters; text with no unit stays null. Ranges in days to harvest use the midpoint. Water and sun text map to the enums only when the match is unambiguous, otherwise null with the original text kept in a details field for display.
- **Quality map:** a field parsed from the source is marked source, a blank is missing, a value computed from other fields is derived, and a value from the core crop set is verified. Nothing is ever filled to make a record look complete.
- **Outputs:** catalog.json (versioned, content-hashed), search-index.json (compact, for MiniSearch, at most 600 KB gzipped), and catalog-coverage.md (percentage of records with each field, by category). CI fails if the index exceeds its budget.
- **Facts only.** When adding core crop values from other sources, record facts and their URLs. Never copy prose from a source whose license does not allow it; write short descriptions yourself.

## 11. Task list

Each task lists its dependencies, what to do, and what must be true when it is done. Tasks marked human checkpoint need the owner: stop, report, and wait.

### Phase 0: Foundations

**P0-01 Repository and tooling**

- Depends on: nothing.
- Do: create the pnpm workspace in the layout of section 4, a strict shared TypeScript config, ESLint, Prettier, a pre-commit hook, and scripts for dev, build, test, lint and typecheck. Look up and pin dependency versions per section 1 and write docs/stack.md.
- Done when: on a clean clone, pnpm install then typecheck, lint and test all pass, and docs/stack.md lists every dependency with its version and release date.

**P0-02 Continuous integration**

- Depends on: P0-01.
- Do: add a pipeline running lint, typecheck, unit tests, build and Playwright tests, with dependency caching. Ask the owner which code host and CI provider they use.
- Done when: a pull request with a deliberate lint error fails the pipeline, and a clean one passes.

**P0-03 Shared schemas**

- Depends on: P0-01.
- Do: in packages/shared, write Zod schemas and TypeScript types for every table in section 5, the enums, the Op type, and branded types for IsoDate (YYYY-MM-DD), MonthDay (MM-DD) and Ulid.
- Done when: every table in section 5 has a schema with tests for valid and invalid rows.

**P0-04 Core units and geometry**

- Depends on: P0-03.
- Do: implement sections 6.1 and 6.2 with table-driven and property tests.
- Done when: coverage on these modules is at least 95 percent of lines, all property tests pass, and fillRegion never returns a point that fails circleFitsInArea.

**P0-05 UI package and gallery**

- Depends on: P0-01.
- Do: implement the tokens and required components from section 9, a Tailwind preset, and a /gallery route showing every component in dark and light.
- Done when: the gallery renders at 390 pixels wide, an automated accessibility scan reports no serious violations, and Playwright screenshot baselines exist for both themes.

**P0-06 Web shell and PWA**

- Depends on: P0-05.
- Do: build the app shell with the four-tab bottom nav, TanStack Router with placeholder screens, the web manifest (name, 192 and 512 pixel icons, a maskable icon, theme color #0e1310, standalone display), a service worker with app-shell precache and an offline fallback, and safe-area handling.
- Done when: loading the app, switching to airplane mode and reloading still shows the shell, and the Lighthouse installability checks pass on localhost.

**P0-07 Local database layer**

- Depends on: P0-03.
- Do: define the Dexie schema for all synced tables, implement mutate() with the outbox (section 7.1), the device ID, and a hybrid logical clock, and expose typed hooks for live queries.
- Done when: tests show a row and its op are written in one transaction, the clock is monotonic under a property test, and data survives a reload.

**P0-08 Server skeleton**

- Depends on: P0-03.
- Do: Hono app with environment config (PORT, DATA\_DIR, LOG\_LEVEL), pino logging, GET /healthz, Drizzle schema and committed migrations for all tables, a migration runner at start, graceful shutdown, and static serving of the web build with single-page fallback and long cache headers for hashed assets.
- Done when: /healthz returns 200, running migrations twice changes nothing, and the database file lives in DATA\_DIR.

**P0-09 Docker image and compose**

- Depends on: P0-06, P0-08.
- Do: a multi-stage Dockerfile running as a non-root user, a compose file with a ./data volume and a health check, and buildx instructions for amd64 and arm64. Confirm better-sqlite3 installs on the chosen base image for both architectures.
- Done when: docker compose up serves the app on port 3000, data persists across restarts, both architectures build, and the image is under 250 MB.

**P0-10 HTTPS and deployment guide (human checkpoint)**

- Depends on: P0-09.
- Do: write docs/deploy.md covering the NAS reverse proxy with a certificate and the Tailscale option, trusting the forwarded protocol header, verifying a secure context in the browser, and installing the PWA on iOS and Android.
- Done when: the owner confirms on their own NAS that the app loads over HTTPS and can be installed. Report which option they chose.

### Phase 1: Plant data and plant repository

**P1-01 Vendor the dataset**

- Depends on: P0-01.
- Do: place the pinned source files in data/source/ with the LICENSE and ATTRIBUTION files and a checksum script. If you have no network access, ask the owner to supply the files.
- Done when: checksums verify and a README documents each file and column.

**P1-02 CSV loader**

- Depends on: P1-01.
- Do: implement the loader described in section 10 with tests using fixtures that contain quoted commas, escaped quotes, embedded newlines, a byte order mark and CRLF.
- Done when: all fixtures parse correctly and the full dataset loads with the expected record count.

**P1-03 Normalization**

- Depends on: P1-02, P0-03.
- Do: map source rows to the plant model, applying the parsing rules and quality map in section 10, and group varieties under species.
- Done when: tests with fixture rows from every category pass and a property test shows no field is ever set when the source value is blank.

**P1-04 Families and relations**

- Depends on: P1-03.
- Do: add a genus-to-family mapping for common crops in packages/catalog, populate family where known (leave null otherwise), and convert companion and antagonist terms into plant\_relations rows, using an exact plant match first and otherTerm second.
- Done when: a report lists unresolved terms, and the families that matter for rotation (nightshade, brassica, cucurbit, legume, allium, carrot family, goosefoot and amaranth, and daisy) are set for every catalog entry of those crops. The owner reviews the mapping file.

**P1-05 Coverage report (human checkpoint)**

- Depends on: P1-03.
- Do: generate docs/catalog-coverage.md showing field completeness by category and for a list of the 150 most common home-garden crops. If a copy of the OpenFarm archive or other open sources can be obtained, include them in the comparison. Recommend which sources to merge.
- Done when: the report is committed and the owner records a decision in docs/decisions/.

**P1-06 Hand-verified core crops**

- Depends on: P1-05.
- Do: create data/core-crops.yml for about 150 crops with spacing, days to maturity, sun, water, frost tolerance, family and zone windows, each with at least two source URLs, and merge it into the pipeline with precedence over source data.
- Done when: the schema validates, every value has two sources, and any value that could not be verified is left null.

**P1-07 Catalog build output**

- Depends on: P1-04.
- Do: emit the versioned catalog.json and search-index.json, serve them from the server with ETag and gzip, add GET /api/catalog/version, and cache them in the service worker.
- Done when: the index stays within the 600 KB gzipped budget (checked in CI) and the app loads the catalog offline after one visit.

**P1-08 Plant list and search**

- Depends on: P1-07, P0-05, P0-07.
- Do: build the plant list with a virtualized list, two-line cards, filters (section 8.3), and offline search with MiniSearch using a 120 ms debounce.
- Done when: a search returns in under 50 ms on a throttled mid-range emulation, search works in airplane mode in a Playwright test, and a 390 pixel screenshot is committed.

**P1-09 Plant detail and overrides**

- Depends on: P1-08.
- Do: build the detail page per section 8.3 and the override editor writing plant\_overrides through mutate().
- Done when: an override persists offline, appears labeled as yours, and every missing field shows Not listed.

### Phase 2: Bed designer

**P2-01 Onboarding and settings**

- Depends on: P0-07, P0-06.
- Do: implement the onboarding flow and the units, theme and garden settings. Until accounts exist (P4), create a local-only profile that P4 later attaches to an account.
- Done when: an end-to-end test completes onboarding and the garden settings persist after reload.

**P2-02 Yard view**

- Depends on: P2-01, P0-04.
- Do: render areas on the yard map, an add-area wizard with imperial inputs, move and rotate, rename, and soft delete with undo.
- Done when: five areas of different shapes can be created and positioned and persist after reload.

**P2-03 Viewport engine**

- Depends on: P2-02.
- Do: pan and zoom with pinch, wheel and double tap, zoom limits of 1 to 8 times, bounds clamping, and tested coordinate conversion between centimeters and screen pixels.
- Done when: pinch zoom works under Playwright touch emulation and the transform math has unit tests.

**P2-04 Area canvas rendering**

- Depends on: P2-03.
- Do: render the layer stack from section 8.2 with memoized layers and ghost and dormant states.
- Done when: 300 plantings pan at 55 frames per second or better under 4 times CPU throttling, with the measurement method documented.

**P2-05 Time scrubber**

- Depends on: P2-04.
- Do: a persistent slider above the nav with month ticks, frost markers from the garden settings, play and pause, a year stepper, and a Today button.
- Done when: moving the scrubber updates the canvas within 100 ms and the scrubber is visible on the Garden tab only.

**P2-06 Placement flow**

- Depends on: P2-04, P1-08.
- Do: the bottom-sheet plant picker, placement mode with the reticle, live checkPlacement preview, Place here and Place another. Where the plant calendar gives a window for the garden zone, prefill dates from it; otherwise ask the user for dates. Never invent dates.
- Done when: an end-to-end test places three different plants and each shows the correct conflict state.

**P2-07 Move and edit gestures**

- Depends on: P2-06.
- Do: implement every row of the gesture table in section 8.2, including long-press pickup, haptics, the magnified readout, snap toggle, nudge pad and copy.
- Done when: each gesture works under touch emulation and has a button equivalent.

**P2-08 Inspector sheet**

- Depends on: P2-06.
- Do: the three snap points and contents from section 8.2, with date steppers, method, quantity, notes and conflict chips with explanations.
- Done when: the map stays visible above the sheet at peek and half heights, and edits save immediately.

**P2-09 Conflict feedback, layers and accessibility**

- Depends on: P2-06.
- Do: icons with text for conflict states, layer toggles (sun, companions, labels, spacing circles), the list view alternative, and keyboard control on desktop (arrow keys to move, Enter to select, Delete to remove).
- Done when: a grayscale screenshot still conveys every conflict state, and a keyboard-only test can place and move a plant.

**P2-10 Fill region**

- Depends on: P2-06, P0-04.
- Do: draw a region, choose grid or staggered, preview the points with conflicts, and apply them as one undoable step.
- Done when: filling a 4 by 8 foot bed with 12 inch spacing produces the expected count and no spacing conflicts.

**P2-11 Undo, redo and history**

- Depends on: P2-07.
- Do: a command stack of mutation batches with a limit of 100, undo and redo buttons, toasts with Undo, and a history sheet.
- Done when: tests show undo and redo restore exact state for move, copy, remove, fill and date edits.

**P2-12 Sun fit hint**

- Depends on: P2-06.
- Do: compare plant sun needs to the area sun value and show a non-blocking hint on mismatch (for example a full-sun plant in a shade area). Unknown values produce no hint.
- Done when: unit tests cover each combination and unknown values.

### Phase 3: Tasks and calendar

**P3-01 Task generation in core**

- Depends on: P0-04.
- Do: implement section 6.5 in packages/core, with fixtures for direct-sown, transplanted, perennial and missing-data plantings.
- Done when: tests prove regeneration with unchanged inputs yields an empty diff, completed or userEdited tasks are never touched, and a missing input produces a hint instead of a task.

**P3-02 Wire generation into the app**

- Depends on: P3-01, P2-06.
- Do: run the generator whenever a planting is created, edited or removed, inside the same local mutation batch. For creation, apply the result automatically. For edits to dates or method, show the diff dialog (section 8.4) and apply only on confirmation.
- Done when: placing a transplanted tomato creates the expected tasks, and moving its transplant date by a week offers to move its tasks.

**P3-03 Task list screen**

- Depends on: P3-02, P0-05.
- Do: groups Overdue, Today, This week and Later, filters by area and type, swipe to complete or snooze with button equivalents, multi-select, and a completion flow that asks for an optional harvest weight on harvest tasks.
- Done when: an end-to-end test completes, snoozes and bulk-completes tasks, and the list works offline.

**P3-04 Manual and recurring tasks**

- Depends on: P3-03.
- Do: an add-task sheet (type, title, due date, area, planting) and recurrence (daily, every N days, weekly on chosen days, monthly) stored as a restricted RRULE. A recurring task is a template; materialize instances for the next 30 days each time the app opens and once a day on the server. Put expandRecurrence in core.
- Done when: expansion has table-driven tests and materializing twice creates no duplicates.

**P3-05 Calendar data in core**

- Depends on: P3-01.
- Do: functions that build calendar items (task due dates, planting start, harvest window, removal, frost dates) for a date range, grouped for month, week and agenda views.
- Done when: tests cover year boundaries, leap years and daylight-saving changes in the garden timezone.

**P3-06 Calendar views**

- Depends on: P3-05.
- Do: Month (dots with a day list below on phones), Week, and Agenda views, frost markers, and tapping an item opens its planting or task.
- Done when: all three views render at 390 pixels wide, and a screenshot baseline exists for each.

**P3-07 Bed timeline**

- Depends on: P3-05, P2-02.
- Do: show occupancy by area across the selected year, with a sticky label column, horizontal scrolling, a Today marker and frost markers.
- Done when: the label column stays visible while scrolling and a bar tap opens the planting.

**P3-08 Rescheduling**

- Depends on: P3-06, P3-02.
- Do: on phones use the date picker and steppers. At 768 pixels or wider, allow dragging bars and items, always passing through the diff dialog.
- Done when: rescheduling by either method updates the planting, the designer and the tasks consistently.

**P3-09 Calendar export builder**

- Depends on: P3-05.
- Do: a core function that produces an iCalendar document of tasks and key planting dates as all-day events, with stable UIDs, escaped text and lines folded at 75 octets.
- Done when: the output validates against a standard iCalendar parser in a test and re-exporting unchanged data yields identical UIDs.

**P3-10 Missing-data hints**

- Depends on: P3-02.
- Do: where a planting cannot generate a task for lack of data, show a small hint on the planting and in the inspector saying exactly what is missing and how to supply it.
- Done when: a plant with no days to maturity shows the hint and clears it after an override is entered.

### Phase 4: Accounts and sync

**P4-01 Authentication**

- Depends on: P0-08.
- Do: register, login, logout and me endpoints. Hash passwords with scrypt (N 32768, r 8, p 1, a 16-byte salt, a 64-byte key) and compare in constant time. Store only a hash of each session token. Rate limit as in section 7.4.
- Done when: tests cover wrong password, rate limiting, session expiry and logout invalidation.

**P4-02 Households and invites**

- Depends on: P4-01.
- Do: the first registration creates the household and an owner. Later registrations require the household invite code (8 characters, no look-alike letters). The owner can rotate the code and list members.
- Done when: a test proves a user can never read or write another household data through any endpoint.

**P4-03 Server op application**

- Depends on: P0-08, P0-03.
- Do: implement section 7.2 on the server, including per-field clocks, idempotency by op id, validation, ownership checks, and the ops table with a monotonic sequence number.
- Done when: a property test shows that applying the same set of ops in any order gives the same final state, and tests cover delete and resurrect.

**P4-04 Sync endpoints**

- Depends on: P4-03.
- Do: push, pull and stream endpoints exactly as in section 7.3.
- Done when: pagination works across 5,000 ops and the stream reconnects cleanly after a server restart.

**P4-05 Client sync engine**

- Depends on: P4-04, P0-07.
- Do: flush the outbox with exponential backoff, detect online and offline, run a pull loop that also reacts to the stream, apply remote ops in one Dexie transaction using the same last-writer-wins rule, show a status indicator (synced, syncing, offline, needs attention), and on first sign-in upload the local profile data as ops.
- Done when: edits made offline appear on the server after reconnecting and remote edits appear locally without a reload.

**P4-06 Multi-device test**

- Depends on: P4-05.
- Do: a Playwright test using two browser contexts that edit the same planting offline and then reconnect.
- Done when: both contexts converge to identical data and neither loses an unrelated field edit.

**P4-07 Calendar feed endpoint**

- Depends on: P3-09, P4-01.
- Do: serve the feed at the tokenized address, with a button in More to copy it and to rotate the token.
- Done when: the feed imports into a standard calendar app, and rotating the token invalidates the old address.

**P4-08 Backups**

- Depends on: P0-08.
- Do: a CLI command that uses the SQLite online backup into DATA\_DIR/backups with a timestamp, a nightly run inside the server (hour configurable), retention of the newest 14 backups, and a documented restore procedure that includes the photos folder.
- Done when: a test restores a backup into a fresh directory and the app starts with the same data.

**P4-09 Household features**

- Depends on: P4-02, P3-03.
- Do: task assignee selection, display of who completed a task and when, and initials avatars.
- Done when: two accounts can assign and complete tasks and see each other's changes.

**P4-10 Security pass**

- Depends on: P4-04.
- Do: require the same-site cookie plus an origin check on state-changing requests, set security headers including a content security policy that allows only the app's own origin, validate all request sizes, and review logging so no passwords, cookies or tokens are logged.
- Done when: a written checklist in docs/security.md is complete and automated tests cover the origin check and header presence.

### Phase 5: Extras

**P5-01 Succession core**

- Depends on: P2-06, P3-01.
- Do: implement section 6.7 in packages/core.
- Done when: tests show deterministic output, frost rules honored, unplaceable rounds reported with reasons, and applying then undoing leaves state unchanged.

**P5-02 Succession wizard**

- Depends on: P5-01.
- Do: a step flow (plant, area, first start, interval, rounds), a preview on the map with the proposed plantings and flags, and an Apply button that creates everything as one undoable step.
- Done when: an end-to-end test plans six lettuce rounds into a bed and the resulting tasks and calendar entries are correct.

**P5-03 Rotation checker**

- Depends on: P2-06.
- Do: implement section 6.6 and surface warnings in the placement preview and the inspector, with the earlier planting named and linked.
- Done when: placing a tomato in a bed that held potatoes last year shows a warning, and an unknown family shows none.

**P5-04 Weather service**

- Depends on: P0-08.
- Do: an Open-Meteo client with a cache table, at most one fetch per garden every 3 hours, timeouts, and graceful behavior when the service or the network is unavailable. Setting WEATHER\_ENABLED to false disables it.
- Done when: tests with a mocked service cover success, timeout and malformed responses.

**P5-05 Frost alerts and push**

- Depends on: P5-04, P4-01.
- Do: implement section 6.8, generate VAPID keys on first start, add subscription endpoints, and a settings flow that requests notification permission only after an explicit tap and explains that iPhones require the app to be installed to the home screen. Send at most one frost alert per garden per night. Create a frost\_protect task (source weather) for the night concerned. Tapping the notification opens the Plan tab.
- Done when: a simulated forecast below the threshold sends one notification and creates one task, and a repeat run sends nothing new.

**P5-06 Morning digest**

- Depends on: P5-05, P3-04.
- Do: at the household morning time, send one notification summarizing tasks due today, only if there are any.
- Done when: a test with a fake clock sends exactly one digest per day.

**P5-07 Journal and photos**

- Depends on: P4-04.
- Do: journal entries with text, optional area and planting links and photos. Capture from the camera, keep queued photos as blobs in IndexedDB until uploaded, and on the server resize to a 2048 pixel long edge plus a 400 pixel thumbnail. Confirm the chosen image library installs on both architectures.
- Done when: a photo taken offline uploads after reconnecting and appears on a second device.

**P5-08 Yield statistics**

- Depends on: P5-07.
- Do: implement section 6.9 and a stats screen with totals by plant, area and year, drawn as simple accessible SVG bar charts with a table alternative, formatted in pounds and ounces.
- Done when: tests verify the aggregation and the screen has no values that cannot be traced to journal entries.

**P5-09 Harvest completion flow**

- Depends on: P5-07, P3-03.
- Do: completing a harvest task offers weight and photo and creates the linked journal entry in the same batch.
- Done when: completing a harvest with 2 lb 4 oz stores 1021 grams and shows 2 lb 4 oz.

**P5-10 Notification settings**

- Depends on: P5-06.
- Do: controls for morning time, frost alerts on or off, and the frost threshold in degrees Fahrenheit, stored per user.
- Done when: changes take effect on the next scheduled run.

### Phase 6: Polish and release

**P6-01 Performance pass**

- Depends on: all earlier phases.
- Do: split the designer into its own lazy chunk, enforce a bundle budget of 200 KB gzipped JavaScript on the first route in CI, and tune rendering.
- Done when: Lighthouse on a throttled mobile profile scores at least 85 for performance and 95 for accessibility, and the designer budget from section 8.2 is met.

**P6-02 Accessibility audit**

- Depends on: P6-01.
- Do: run the automated scan on every route, then walk through the designer, task list and calendar with VoiceOver and TalkBack and record the results in docs/accessibility.md.
- Done when: there are no serious automated findings and every manual finding is fixed or logged with a reason.

**P6-03 Real device test (human checkpoint)**

- Depends on: P6-01.
- Do: write a checklist covering installing the PWA, offline use, placing and moving plants, push notifications and the calendar feed on an iPhone and an Android phone, then ask the owner to run it.
- Done when: the owner reports results and every failure has a fix or a logged issue.

**P6-04 Documentation**

- Depends on: P4-08.
- Do: README, docs/architecture.md, final docs/deploy.md, docs/backup-restore.md, and docs/contributing.md.
- Done when: someone with only the docs can deploy to a NAS and restore a backup.

**P6-05 Assistant interface stub**

- Depends on: P5-01.
- Do: in packages/core, define typed tool descriptions (checkPlacement, findOpenSpace, proposeSuccession, listTasks) and a Proposal type for preview and apply. Build no provider and no UI.
- Done when: the types compile and a test confirms each tool wraps an existing core function.

**P6-06 Release**

- Depends on: P6-02, P6-04.
- Do: tag a version, write the changelog, publish a versioned image tag, pin it in the sample compose file, and write a smoke-test script covering health, login, a sync round trip and a backup.
- Done when: the smoke test passes against the released image on both architectures.

## 12. Testing, performance and CI gates

- **Gates on every pull request:** lint, typecheck, unit tests, build, Playwright suite on Chromium and WebKit at 390 by 844 pixels, the bundle and search-index size budgets, and no new serious accessibility findings.
- **Unit and property tests:** core has 90 percent line coverage overall and 95 percent on geometry and scheduling. Property tests cover unit round trips, fillRegion, hybrid clock monotonicity, op application order independence, and idempotent task generation.
- **End-to-end flows:** onboarding, place and move a plant, scrub the date, complete a task, edit a date and accept the task diff, work offline then sync, run the succession wizard, and install and open the PWA.
- **Visual regression:** screenshots of the gallery and key screens in dark and light at 390 pixels wide.
- **Performance:** a synthetic garden with 300 plantings and 1,000 tasks is used for the frame rate and response-time budgets.
- **Evidence:** attach test output or screenshots to every task report.

## 13. Deployment and operations

| Setting | Default | Purpose |
| --- | --- | --- |
| PORT | 3000 | HTTP port inside the container |
| DATA\_DIR | /data | Database, photos and backups |
| LOG\_LEVEL | info | pino log level |
| TRUST\_PROXY | false | Set true behind the NAS reverse proxy so forwarded protocol and address headers are trusted |
| PUBLIC\_URL | (empty) | Used in notification links and the calendar feed address |
| BACKUP\_HOUR | 3 | Local hour for the nightly backup |
| BACKUP\_RETENTION | 14 | Number of backups kept |
| WEATHER\_ENABLED | true | Turns the forecast service on or off |

- **Volume layout:** /data/sproutscout.db (with its write-ahead files), /data/photos/, /data/backups/. Mount one host folder at /data.
- **Upgrades:** pull the new image and restart; migrations run automatically. Roll back by restoring the latest backup and starting the previous image.
- **Health:** the container health check calls /healthz. Logs go to standard output as JSON.
- **Resources:** a single process, a memory target under 256 MB idle, and no other containers are required.

## 14. Reference constants

Use these exact values unless a task says otherwise.

- **Spacing:** radius is half of spacingCm. Overlap tolerance 1 cm. Relation distance 66 cm (26 inches).
- **Designer:** long-press 250 ms, drag snap 3 inches (toggle off allowed), succession scan step 7.5 cm, zoom 1 to 8 times, minor grid 6 inches, major grid 12 inches, hit radius at least 22 pixels.
- **Scheduling:** harden-off 7 days before transplant, default harvest window 14 days (shown as an assumption), rotation lookback 3 years, inspect perennials 14 days before the last spring frost, materialize recurring tasks 30 days ahead.
- **Frost:** default alert threshold 1 degree Celsius (about 34 degrees Fahrenheit), forecast horizon 48 hours, one alert per garden per night.
- **Undo and feedback:** undo toast 6 seconds, undo stack 100 steps, motion 150 to 220 ms.
- **Server:** session 90 days sliding, login limit 10 per 15 minutes, body limit 1 MB (photos 15 MB), weather fetch at most every 3 hours per garden, 14 backups kept.
- **Budgets:** first-route JavaScript 200 KB gzipped, search index 600 KB gzipped, image under 250 MB, idle memory under 256 MB, 55 frames per second with 300 plantings, interaction response under 100 ms.
- **Glossary:** an **area** is a bed, pot, path, structure or tree on the yard map. A **planting** is one plant or one filled region in an area with dates. **Occupancy** is the date interval during which a planting uses its space. A **quality badge** states where a plant value came from (verified, source, derived, yours, not listed).

## 15. Open items and escalation

**Stop and ask the owner when:**

- a task needs a decision not covered here, or two parts of this document conflict;
- a dependency cannot be installed on both x86 and ARM;
- the plant dataset cannot be obtained or its license is unclear for a source you want to add;
- a test cannot be made to pass without weakening a rule in section 1 (especially never inventing data);
- you would change a fixed decision in section 2.

**Items waiting on the owner:**

- Which code host and CI provider to use (P0-02).
- Which HTTPS option on the NAS, and confirmation it works (P0-10).
- The plant-data source decision after the coverage report (P1-05) and review of the family mapping (P1-04).
- Approval of the light theme colors, and the app icon and name artwork. Until supplied, create a simple placeholder icon and flag it.
- Real-device test results (P6-03).

**Release checklist:**

- [ ] All Done-when items are met for every task, with evidence attached.
- [ ] CI is green on both architectures.
- [ ] The owner has installed the PWA from their NAS over HTTPS and used it offline.
- [ ] A backup was restored successfully into a clean directory.
- [ ] The attribution for the plant dataset is visible in the app and in the repository.
- [ ] docs/ is complete and a person can deploy from it alone.
