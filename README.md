# SproutScout

SproutScout is a mobile-first home garden planner. The app includes an offline plant library and local care overrides. Garden and planning screens are prototypes. The staged product plan is in
[SproutScout 2.0 — Agent Build Handoff.md](SproutScout%202.0%20%E2%80%94%20Agent%20Build%20Handoff.md).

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
