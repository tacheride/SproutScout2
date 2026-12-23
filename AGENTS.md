# SproutScout

## Start here in a new chat

- Run `git status -sb` and `git log -3 --oneline`. The app is on [main](https://github.com/tacheride/SproutScout2/tree/main)
  following [PR #1](https://github.com/tacheride/SproutScout2/pull/1).
  Check current refs before switching branches or merging.
  Stage explicit files. Leave untracked research in `docs/plant-gaps/` and
  `docs/ux-audit/` alone. The tracked gap inventory is in `docs/plant-gaps/current/`.
- Read the relevant section of the [roadmap](SproutScout%202.0%20%E2%80%94%20Agent%20Build%20Handoff.md)
  and the feature notes below. Check the implementation for later changes.
  Matt chose P5-01 through P5-04, Growing Plans (P5A), Garden Blocks,
  the local journal and harvests, in-app frost warnings, browser ZIP backups
  and optional household sync with invitations and calendar feeds. For opt-in
  [background notifications](docs/notifications.md), see P5-05, P5-06 and P5-10. See [backup and sync](docs/backup-restore.md) and
  [server backups](docs/server-backups.md).
- Garden edits live in browser IndexedDB per device, browser and origin.
  Keep the same protocol, host and port when testing existing gardens.
  Only synced edits and their journal photos reach server SQLite. Preserve
  local ZIP export, restore preview and the pre-restore safety copy. Preserve LAN
  HTTP support, including the ID fallback. PWA installation needs a secure context.

### Product decisions to preserve

- Keep the [map-first workflow](README.md#map-first) mobile-friendly.
  Default framing fits growing areas. Keep labels off crops, drag to move,
  and use +/− to resize. Raised and ground beds belong in Add area and
  editing. Keep first-time setup simple.
- [Growing Plans](docs/plant-task-plan.md) link indoor sowing, hardening,
  planting and harvest to local dates. Preserve fixed edits, shared bed prep
  and legacy plans. New seeded plans with known germination days get one
  editable check. Purchased starts do not. Keep tasks and Calendar aligned.
- [Garden Blocks](docs/garden-blocks.md) offers 13 searchable three-crop plans.
  Keep stored plan IDs stable. Check spacing, sun, frost dates and occupancy.
  Family rotation warnings cover three prior years and remain advisory.
  Preserve grouped undo, completed work and user edits. Recipes live in
  `apps/web/src/garden/blockPlans.ts`. Update fixtures and browser assertions
  when expanding the library.

### Catalog and local data

- Matt wants **one merged catalog** in local Docker. Follow the
  [source policy](docs/decisions/catalog-source-policy.md) and
  [seed review](docs/seed-review.md). Fill only missing fields. Preserve
  existing evidence, false, zero, variety identity and household overrides.
  Keep conflicting or ambiguous matches out. Cold tolerance is distinct
  from frost tolerance.
- Last verified deployment used image `b04394315caf` and merged catalog
  `2026.12.15-9194496cfda9` with 2,581 plants and 21,880 relations.
  Its 3,518 additions include 342 local-only facts. Verify current versions
  against the new build each time.
- A fresh clone lacks the ignored `compose.override.yml` and `docs/ST_data/`.
  Keep the raw snapshot, generated private files, override, databases and
  backups out of Git and image layers. If the local mount or source is
  missing, flag it before replacing Matt's app. Never silently drop those facts.

## Deployment routing

For every authorized deployment, delegate the entire routine workflow to one
`gpt-6-luna` worker at low reasoning effort **before running Docker commands**.
This takes precedence over the direct-work default below. If Luna is unavailable,
use the least expensive capable worker available. If delegation is unavailable,
say so and follow the same runbook directly.

- The primary agent supplies the target, revision, approvals and existing test
  results. Review the worker's evidence without repeating successful checks.
- The worker owns preflight, required validation, cached build, rollback tag,
  verified online SQLite backup before replacing an existing local app,
  rollout and live verification. Follow the Docker steps below.
- Report the running image, URL, health, feature check, backup and rollback
  references. Escalate failures or unexpected data risks to the primary agent.
  Deployment safeguards and approval requirements still apply.

## Docker Desktop on Windows

Run Compose from the repository root. On Matt's PC Docker Desktop is installed
per user under `C:\Users\Matt\AppData\Local\Programs\DockerDesktop`. Codex
shells may lack Docker on PATH and may redirect LOCALAPPDATA. Use USERPROFILE
and add the **whole bin directory** so Buildx can find
`docker-credential-desktop.exe` too. Repeat this setup in each new PowerShell
process that runs Docker. It leaves the system PATH unchanged.

```powershell
$dockerBin = Join-Path $env:USERPROFILE 'AppData\Local\Programs\DockerDesktop\resources\bin'
if (Test-Path -LiteralPath (Join-Path $dockerBin 'docker.exe')) {
    $env:Path = "$dockerBin;$env:Path"
}
docker version --format '{{.Server.Version}}'
docker compose ps
```

The Codex sandbox on this PC denies access to the Docker Desktop Linux engine
named pipe. Request host execution with `require_escalated` for commands that
need the engine. Include the PATH setup in that same command. If discovery
fails, check the standard install under
`$env:ProgramFiles\Docker\Docker\resources\bin` and the active Docker context.
An empty process list or failed PATH lookup in the sandbox is inconclusive.

## Local deployment

- For status checks, inspect the existing service without rebuilding or restarting it.
  The Compose service is `sproutscout`, its local image is `sproutscout:local`,
  and the default URL is `http://localhost:3000`. Check for a host port
  override with `docker compose port sproutscout 3000`.
- Preserve the merged local catalog when `compose.override.yml` mounts it.
  Follow [Local merged catalog](docs/docker.md#local-merged-catalog) after
  validation so a stale mount cannot hide new catalog data. Check the live
  API against the merged version. Keep private inputs out of the image.
- For an authorized local update, reuse Docker's build cache and build only
  the native platform. Use `docker compose up -d --build --wait sproutscout`.
  If the tested image is already tagged `sproutscout:local`, use
  `--no-build --pull never` in place of `--build`. Reserve multi-platform builds for NAS
  releases, architecture-specific changes or explicit verification requests.
- Preserve the existing `./data` bind mount. Before replacing an existing
  local app, use SQLite's online backup API for
  `/data/sproutscout.db`, verify the backup with `PRAGMA integrity_check`,
  and retain the prior image ID under a rollback tag.
- Verify Compose health, `/healthz` and `/api/catalog/version`. When checking
  catalog changes, compare the version with the expected build and confirm
  `/api/catalog/full` returns JSON with plants and relations. An outdated
  build can return the HTML app shell with HTTP 200 for an unknown API route.
- For isolated restart tests, use disposable data and rediscover dynamically
  assigned ports with `docker port` after each restart.

See [Docker testing](docs/docker.md) and [NAS deployment](docs/deploy.md).

## Project skills

Use the relevant [project skill](.agents/skills) for repeatable work. Load only
the matching instructions. Keep deployment routing above in force.

| Task                                   | Skill                                                                          |
| -------------------------------------- | ------------------------------------------------------------------------------ |
| Local status or authorized deployment  | [sproutscout-docker](.agents/skills/sproutscout-docker/SKILL.md)               |
| Plant data review or enrichment        | [sproutscout-catalog](.agents/skills/sproutscout-catalog/SKILL.md)             |
| Linked tasks and planting schedules    | [sproutscout-growing-plans](.agents/skills/sproutscout-growing-plans/SKILL.md) |
| Seasonal recipes and block assignments | [sproutscout-garden-blocks](.agents/skills/sproutscout-garden-blocks/SKILL.md) |
| Mobile mockups and garden interactions | [sproutscout-map-ux](.agents/skills/sproutscout-map-ux/SKILL.md)               |
| Local checks and test recovery         | [sproutscout-verification](.agents/skills/sproutscout-verification/SKILL.md)   |

## Agent routing and usage

Optimize total work through a verified result. The primary agent owns design,
integration, risk decisions and final validation.

### When to delegate

- Default to direct work. Use existing scripts for searches, builds, formatting,
  test runs and deployment checks. Never start an agent just to run a command.
- Delegate a bounded task when a short brief can replace substantial primary
  work or independent review materially reduces risk. Keep tightly coupled
  changes together. Count briefing, review and integration in the cost.
- Start with one worker when useful. Run two or three concurrently only for
  independent work with clear ownership and meaningful benefit. No recursive
  delegation without explicit permission.
- Give each worker the goal, relevant paths, interfaces, constraints and
  acceptance checks. Prefer a fresh context over copying the conversation.
  Assign one writer per file. Reuse the same worker for related follow-ups.
- Ask for changed files, check results and unresolved risks only. Omit empty
  sections and full logs. Review the diff against the brief before integration.

### Model defaults for delegated work

Choose the lowest-cost capable option available. Set model and reasoning
effort explicitly when supported. These preferences apply to workers only.

| Work                                                                  | Model           | Effort |
| --------------------------------------------------------------------- | --------------- | ------ |
| Focused investigation, routine tests, docs, configuration             | `gpt-6-luna`    | low    |
| Feature implementation, APIs, database changes, debugging             | `gpt-6.2-sol`   | medium |
| Complex architecture, high-risk changes, difficult independent review | `gpt-6.3-astra` | high   |

If unavailable, use a comparable supported option or finish directly.
Start at the appropriate risk level. After a failed attempt, use the evidence
to narrow the problem. If the same failure recurs, change approach or escalate
with a concise reproducer. Avoid restarting the investigation from scratch.

### Verification and context

- Read the relevant handoff section, decisions and changed files first.
  Search narrowly. Summarize long outputs and retain failure details locally.
  Update durable docs when behavior, decisions or procedures change.
- Use Node 26 and the pnpm version pinned in `package.json`. Check
  `pnpm exec node -v` if the launcher reports another version. On Matt's PC,
  set `$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path $env:USERPROFILE 'AppData\Local\ms-playwright'`
  in the same PowerShell session as browser tests. Use host execution when
  sandbox access fails. Check installed browsers before downloading more.
- Run focused checks during development. Reuse passing results for unchanged
  inputs. Assign one owner to shared resources such as the Playwright server.
- For a phase or cross-cutting change, run `pnpm check` on the integrated
  result. After a failure, reproduce and fix it with the narrowest useful
  check before rerunning the required suite. Preserve all required checks,
  hooks and thresholds. Report anything unverified.

### Deployment safeguards

Keep checks local unless requested otherwise. Validate builds and tests
before deployment. Verify health, logs and rollback readiness afterward.
Never expose secrets. Require explicit approval for production deployments,
destructive operations and irreversible database changes. Report deployment
failures and significant reliability risks promptly.
