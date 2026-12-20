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

**Garden edits are saved in this browser on this device.** SproutScout uses IndexedDB. Opening the app in another browser, on another device, or at a different protocol, hostname or port gives you separate storage. A phone and a laptop connected to the same server do not yet sync gardens.

- Choose a stable address before entering your garden. Avoid clearing site data or using a private browsing session for a garden you want to keep.
- The Docker volume at `./data` holds server data, including SQLite. A server backup alone cannot restore browser-only garden edits.
- For offline use, open **Plants** while connected, wait for the catalog to load and check readiness under **More**. Use trusted HTTPS or localhost for service worker installation.

## Map first

1. **Set up your garden.** Enter your timezone, hardiness zone and frost dates, then create your first bed. Use **Add area** for raised beds, in-ground beds, pots, trees, paths and structures.
2. **Arrange the yard.** In **Edit layout**, drag to move and use the size controls for adjustments. **Growing areas** keeps beds and pots in view. **Whole yard** includes landscaping.
3. **Choose a crop.** Open a bed or search **Plants**. Review spacing, light, maturity and available seed details. Add missing care values for your household or adjust suggestions before placing the plant.
4. **Review your schedule.** Open **Plan** to see tasks and the calendar. Expand a crop for dates and notes, move a task, or export an iCalendar file.

### Three ways to plan a season

| Goal                              | Use                                     | What happens                                                                                                                                              |
| --------------------------------- | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Grow a specific variety           | [Growing Plan](docs/plant-task-plan.md) | Choose a planting method and review linked tasks. Eligible seeded plans include a germination check. You can fix individual dates or skip optional tasks. |
| Stagger harvests of one crop      | **Plan succession**                     | Set an interval and preview up to 12 rounds. Apply or undo the series together.                                                                           |
| Grow different crops in one space | [Garden Blocks](docs/garden-blocks.md)  | Search 13 spring-to-fall sequences by plan, crop or variety. Preview fit, indoor starts, harvests and tasks before reserving the block.                   |

**Crop rotation** shows related plantings from the previous three years. Warnings are advisory. Suggested dates use catalog and frost information and cannot predict actual soil conditions. The forecast service does not currently send frost alerts.

## Journal and harvests

Open **Journal → New entry** to record a note, take or select photos, or weigh a harvest. The date defaults to today in the garden’s timezone. Link an area or a planting to filter the timeline later. Completing a harvest task in **Plan** also creates an entry. Undo reverses the task and entry together.

**Journal → Harvests** totals recorded weights by plant, area or year using the current filters. Unlinked weights appear separately. Use pounds and ounces or grams according to your profile. Entries without weights stay in the timeline.

Photos are saved as JPEGs up to 2,048 pixels on the long side. Keep original photos separately. Clearing site data removes the journal and its photos. They are never uploaded or included in a server backup.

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

The web app and API live in [apps/web](apps/web) and [apps/server](apps/server). [Shared packages](packages) contain garden logic, schemas, UI components, browser persistence and catalog processing. See [AGENTS.md](AGENTS.md) and the [project skills](.agents/skills) for repository workflows.
