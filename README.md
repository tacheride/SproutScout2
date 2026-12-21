# SproutScout

SproutScout is a self-hosted garden planner for phones and desktops. Map your beds, choose what to grow and turn your local frost dates into a calendar of planting and harvest tasks.

You can plan a single plant or give a section of a bed a whole season of crops. For example, **Tomato season** starts with French Breakfast radishes, follows with Cherokee Purple tomatoes and finishes with Grand Rapids lettuce. Preview when to start seeds indoors and when each crop needs the space before you commit.

[Run with Docker Compose](#run-with-docker-compose) · [Plan your first bed](#map-first) · [Browse all 13 Garden Block plans](docs/garden-blocks.md) · [Develop locally](#local-development)

<p align="center">
  <img src="tests/e2e/snapshots/chromium-mobile/plants-mobile.png" width="245" alt="Plant library with search, filters and variety spacing" />
  <img src="tests/e2e/snapshots/chromium-mobile/plan-season.png" width="245" alt="Season calendar showing indoor sowing, hardening and transplant dates for Cherokee Purple" />
</p>

## Run with Docker Compose

Install Git and Docker with Compose v2. The included [compose.yml](compose.yml) builds the app from source. You don't need Node.js on the host.

```sh
git clone https://github.com/tacheride/SproutScout2.git
cd SproutScout2
docker compose up -d --build --wait sproutscout
```

Open [SproutScout](http://localhost:3000). Check [server health](http://localhost:3000/healthz) or the [catalog version](http://localhost:3000/api/catalog/version) if the app doesn't load. Run `docker compose logs --tail 50 sproutscout` for recent logs.

**Network access.** The default port is 3000 on all host interfaces. For access from this computer only, set `BIND_ADDRESS=127.0.0.1` in a project-root `.env` before starting. Set `HOST_PORT` to change the published port. For a phone on a trusted home network, use the host's LAN address. See [HTTPS and PWA installation](docs/deploy.md) for a reverse proxy or Tailscale.

<details>
<summary>View the Docker Compose configuration</summary>

Save this as `compose.yml` in the repository root if you need to recreate the included file. It uses the repository's [Dockerfile](Dockerfile) and source tree.

```yaml
services:
  sproutscout:
    image: sproutscout:local
    build:
      context: .
      dockerfile: Dockerfile
    ports:
      - '${BIND_ADDRESS:-0.0.0.0}:${HOST_PORT:-3000}:3000'
    environment:
      PORT: '3000'
      DATA_DIR: /data
      WEB_DIST_DIR: /app/web/dist
      MIGRATIONS_DIR: /app/server/migrations
      LOG_LEVEL: info
      WEATHER_ENABLED: ${WEATHER_ENABLED:-true}
      TRUST_PROXY: ${TRUST_PROXY:-false}
    volumes:
      - ./data:/data
    restart: unless-stopped
    healthcheck:
      test:
        - CMD
        - node
        - -e
        - "fetch('http://127.0.0.1:3000/healthz').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
      interval: 30s
      timeout: 3s
      retries: 3
      start_period: 10s
```

</details>

The container runs as UID 1000. On Linux, make sure it can write to `./data`. Stop the service with `docker compose down`. The server files stay on the host. See [Docker operations](docs/docker.md) for local catalog mounts and architecture-specific builds.

## Where your garden lives

**Garden edits are saved in this browser on this device.** SproutScout uses IndexedDB. Opening the app in another browser, on another device, or at a different protocol, hostname or port gives you separate storage. To share one garden between devices, enable [local device sync](#backups-and-device-sync).

- Choose a stable address before entering your garden. Avoid clearing site data or using a private browsing session for a garden you want to keep.
- The Docker volume at `./data` holds server data, including SQLite. A server backup alone cannot restore browser-only garden edits.
- For offline use, open **Plants** while connected, wait for the catalog to load and check readiness under **More**. Use trusted HTTPS or localhost for service worker installation.

## Backups and device sync

1. On the device that has your garden, open **More → Garden backup → Download garden backup**. Save the ZIP somewhere private, preferably on another drive. It contains notes, photos and any saved weather location.
2. To share that garden through your own server, open **More → Device sync → Set up sync**. Create the server’s single owner account on a trusted network. Wait for **Synced at** before connecting a second device.
3. On the second device, open the same SproutScout server in an empty browser profile. Choose **More → Sign in to sync** before creating a garden. Use the same account. Use HTTPS for credentials and private data.

To share with someone else, give them the invite code under **More → Device sync**. They can choose **Join household** in a fresh browser profile. Members can assign tasks, see completed work and [subscribe to the garden calendar](docs/calendar-feed.md). The server keeps [nightly backups](docs/server-backups.md) of synced records. Review the [security checklist](docs/security.md) before connecting other devices.

Sync is optional. Offline changes stay in the browser and upload when the app reconnects. A deletion can reach every signed-in device, so keep independent backups. See [backup, restore and sync](docs/backup-restore.md) for restore previews, sign-out behavior, conflict handling and limits.

See [garden data on the server](docs/architecture.md) for how calendar feeds, recurring tasks and notifications use synced records and handle older databases.

## Map first

1. **Set up your garden.** Enter your timezone, hardiness zone and frost dates, then create your first bed. Use **Add area** for raised beds, in-ground beds, pots, trees, paths and structures.
2. **Arrange the yard.** In **Edit layout**, drag to move and use the size controls for adjustments. **Growing areas** keeps beds and pots in view. **Whole yard** includes landscaping.
3. **Choose a crop.** Open a bed or search **Plants**. Review spacing, light, maturity and available seed details. Add missing care values for your household or adjust suggestions before placing the plant.
4. **Review your schedule.** Open **Plan → Today** for the daily overview or choose **Tasks** or **Calendar** for the full schedule. Expand a crop for dates and notes, move a task, or export an iCalendar file.

### Three ways to plan a season

| Goal                              | Use                                     | What happens                                                                                                                                              |
| --------------------------------- | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Grow a specific variety           | [Growing Plan](docs/plant-task-plan.md) | Choose a planting method and review linked tasks. Eligible seeded plans include a germination check. You can fix individual dates or skip optional tasks. |
| Stagger harvests of one crop      | **Plan succession**                     | Set an interval and preview up to 12 rounds. Apply or undo the series together.                                                                           |
| Grow different crops in one space | [Garden Blocks](docs/garden-blocks.md)  | Search 13 spring-to-fall sequences by plan, crop or variety. Preview fit, indoor starts, harvests and tasks before reserving the block.                   |

**Crop rotation** shows related plantings from the previous three years. Warnings are advisory. Suggested dates use catalog and frost information and cannot predict actual soil conditions.

## Weather and frost warnings

**Plan → Today** shows overdue work, today’s tasks and the next six days in your garden’s timezone. Check estimated harvest windows, explore planting ideas from your zone calendar and review recent activity. Log watering, notes or harvests directly to the journal. Use **Log** beside a crop to preselect its bed and planting. Watering logs are journal notes and leave scheduled tasks open.

Open **More → Weather & frost**. Weather starts off. Choose **Enter overnight lows** for a fully offline check for tonight and tomorrow. Alternatively, save **Open-Meteo forecast** to request 48 hours of temperatures and rain. Today shows the forecast for the current hour and totals rain and showers over 24 hours starting at the top of that hour when all readings are available. For in-app weather, only this option sends a location. The browser rounds coordinates to two decimals and sends them through your server to [Open-Meteo](https://open-meteo.com/). Use a nearby town if preferred. Set `WEATHER_ENABLED=false` to disable live requests on the server.

- The default warning threshold is 1 °C (33.8 °F). A banner links to affected crops and areas. An assumed risk marks a warm-season crop with unknown frost tolerance.
- Nights run from noon to the next noon in the garden timezone. When enabled, Plan adds one frost-protection task per affected night for sensitive or assumed-sensitive crops. Existing tasks remain if forecasts change or you switch weather off. Recheck conditions before acting.
- These warnings run while the app is open. You can also opt into background notifications separately. Live requests for the same rounded location share a three-hour server cache, including failed attempts. The browser labels stale forecasts and skips creating tasks from them.
- In-app weather preferences and the last successful forecast stay in this browser. No garden records are sent to the weather provider.

### Background notifications

Sign in to device sync and open **More → Notifications**. Both options start off. Save your preferences, then tap **Enable notifications on this device** on each device that should receive alerts. Use HTTPS or localhost. On iPhone, add SproutScout to the Home Screen and open it from there.

- **Morning digest** sends a single summary at your chosen time in the garden timezone if you have unfinished tasks due today. It includes unassigned tasks and tasks assigned to you.
- **Background frost alerts** use a separate location and Fahrenheit threshold. The server saves coordinates rounded to two decimals and checks Open-Meteo. You can use a nearby town. Each subscribed account gets at most one alert per garden per night on its enabled devices. If sensitive crops are at risk, the whole household shares one protection task. Turning off alerts and saving clears the account’s saved notification location.

Tap either notification to open **Plan**. The server must be running and have internet access. Your browser’s push service delivers encrypted messages. Task titles and crop or bed names can appear on the lock screen. Signing out stops future sends to that session. See [notification behavior and troubleshooting](docs/notifications.md).

## Journal and harvests

Open **Journal → New entry** to record a note, take or select photos, or weigh a harvest. The date defaults to today in the garden’s timezone. Link an area or a planting to filter the timeline later. Completing a harvest task in **Plan** also creates an entry. Undo reverses the task and entry together. If two devices complete the same task offline, the journal counts it once and keeps both sets of photos. When weights differ, the first nonempty weight received by the server counts until you confirm the correct value in **Journal → Edit entry**. Use **New entry** for an additional picking.

**Journal → Harvests** totals recorded weights by plant, area or year using the current filters. Unlinked weights appear separately. Use pounds and ounces or grams according to your profile. Entries without weights stay in the timeline.

The journal shows the newest 50 matching entries first. Choose **Show older entries** to see more. With more than one year of entries, use **Journal year** to narrow the timeline or harvest totals. Totals include every matching entry, including older pages.

Photos are saved as JPEGs up to 2,048 pixels on the long side. Keep original photos separately. Clearing site data removes the journal and its photos. With device sync enabled, photos saved offline stay on the device until it reconnects. The server checks each new JPEG, applies camera orientation, strips embedded metadata and saves a copy up to 2,048 pixels plus a thumbnail up to 400 pixels. Other devices download previews first. Tap a photo to open the full saved JPEG. To keep full photos on this device, enable **More → Garden backup → Keep full photos offline on this device** and wait for all photos to finish syncing.

## Plant catalog

The standard build includes **2,581 entries** covering 1,972 varieties and 609 species. Availability varies by plant. Open **More** for attribution or review [catalog coverage](docs/catalog-coverage.md), [source credits](data/source/ATTRIBUTION.md) and the [data policy](docs/decisions/catalog-source-policy.md).

The standard catalog builds from files included in this repository. An optional [local enrichment workflow](docs/seed-review.md) uses private inputs that are excluded from Git and the Docker image. You do not need those files to run the app.

## Local development

Use Node.js 26 and pnpm 11.25.0 as pinned in [package.json](package.json).

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the URL printed by Vite. The dev command builds the catalog and starts the web app and API. Vite proxies API requests to port 3001. Server development data defaults to `data/dev`.

| Command                                        | Purpose                                                                                           |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `pnpm catalog:build`                           | Rebuild the standard catalog and search index                                                     |
| `pnpm test`                                    | Run unit and integration tests                                                                    |
| `pnpm build`                                   | Build the production app and server                                                               |
| `pnpm exec playwright install chromium webkit` | Install browser test dependencies when missing                                                    |
| `pnpm check`                                   | Verify sources, lint, types, coverage, builds, size budgets, performance and mobile browser flows |

See the [regression tests and physical phone checklist](docs/regression-testing.md) for long-term, offline and multi-device checks.

The web app and API live in [apps/web](apps/web) and [apps/server](apps/server). [Shared packages](packages) contain garden logic, schemas, UI components, browser persistence and catalog processing. See [AGENTS.md](AGENTS.md) and the [project skills](.agents/skills) for repository workflows.

## Continuous integration

The [CI workflow](.github/workflows/ci.yml) runs **SproutScout checks** on pull requests and pushes to `main`. You can also start it manually from Actions. A new push to a pull request cancels the older run for that request.

The Windows runner matches the platform used for the Playwright screenshot baselines. It installs Node 26 and the pnpm version from `package.json`, caches the pnpm store and installs dependencies with the frozen lockfile. It runs `pnpm check` against the standard catalog with isolated test data. No private catalog files, deployment credentials or running Docker service are required.

For a failure, open **SproutScout checks** and find the first failing command. Browser failures can also produce a `playwright-failures` artifact with traces, screenshots and error context, retained for seven days. To inspect an extracted trace locally, run `pnpm exec playwright show-trace path/to/trace.zip`.
