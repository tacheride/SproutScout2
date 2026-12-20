# Stack

Version review date: 2026-12-14. Direct dependency versions are pinned exactly.
The chosen versions favor stable releases that have been available for at least
14 days where a compatible release was available.

## Runtime and package manager

| Tool    | Pin     | Notes                                                         |
| ------- | ------- | ------------------------------------------------------------- |
| Node.js | 26.x    | Active LTS line; runtime constrained in the root package.     |
| pnpm    | 11.25.0 | Workspace package manager available in the build environment. |

## Direct dependency releases

Pins from workspace manifests and release dates from the npm registry. The Node entry records the tested runtime.

| Package                     | Version  | Published (UTC)                                                          |
| --------------------------- | -------- | ------------------------------------------------------------------------ |
| @axe-core/playwright        | 4.14.1   | [2026-11-24](https://registry.npmjs.org/%40axe-core%2Fplaywright)        |
| @eslint/js                  | 10.0.1   | [2026-02-06](https://registry.npmjs.org/%40eslint%2Fjs)                  |
| @hono/node-server           | 2.1.11   | [2026-11-20](https://registry.npmjs.org/%40hono%2Fnode-server)           |
| @playwright/test            | 1.66.0   | [2026-12-10](https://registry.npmjs.org/%40playwright%2Ftest)            |
| @tanstack/react-router      | 1.170.46 | [2026-10-22](https://registry.npmjs.org/%40tanstack%2Freact-router)      |
| @testing-library/react      | 16.3.3   | [2026-08-27](https://registry.npmjs.org/%40testing-library%2Freact)      |
| @testing-library/user-event | 14.6.13  | [2026-11-18](https://registry.npmjs.org/%40testing-library%2Fuser-event) |
| @types/better-sqlite3       | 9.6.0    | [2026-08-01](https://registry.npmjs.org/%40types%2Fbetter-sqlite3)       |
| @types/node                 | 26.6.11  | [2026-11-26](https://registry.npmjs.org/%40types%2Fnode)                 |
| @types/react                | 19.3.3   | [2026-11-25](https://registry.npmjs.org/%40types%2Freact)                |
| @types/react-dom            | 19.3.0   | [2026-09-09](https://registry.npmjs.org/%40types%2Freact-dom)            |
| @vitejs/plugin-react        | 6.3.0    | [2026-11-09](https://registry.npmjs.org/%40vitejs%2Fplugin-react)        |
| @vitest/coverage-v8         | 5.1.2    | [2026-11-25](https://registry.npmjs.org/%40vitest%2Fcoverage-v8)         |
| autoprefixer                | 10.4.21  | [2025-03-09](https://registry.npmjs.org/autoprefixer)                    |
| better-sqlite3              | 13.2.0   | [2026-11-14](https://registry.npmjs.org/better-sqlite3)                  |
| dexie                       | 4.4.7    | [2026-10-19](https://registry.npmjs.org/dexie)                           |
| dexie-react-hooks           | 4.4.0    | [2026-03-18](https://registry.npmjs.org/dexie-react-hooks)               |
| drizzle-kit                 | 0.31.11  | [2026-09-21](https://registry.npmjs.org/drizzle-kit)                     |
| drizzle-orm                 | 0.45.4   | [2026-10-08](https://registry.npmjs.org/drizzle-orm)                     |
| eslint                      | 10.16.0  | [2026-11-27](https://registry.npmjs.org/eslint)                          |
| eslint-config-prettier      | 10.1.8   | [2025-07-18](https://registry.npmjs.org/eslint-config-prettier)          |
| fake-indexeddb              | 6.2.9    | [2026-12-04](https://registry.npmjs.org/fake-indexeddb)                  |
| fast-check                  | 4.11.0   | [2026-11-21](https://registry.npmjs.org/fast-check)                      |
| globals                     | 17.14.0  | [2026-11-01](https://registry.npmjs.org/globals)                         |
| hono                        | 4.13.24  | [2026-12-08](https://registry.npmjs.org/hono)                            |
| husky                       | 9.1.7    | [2024-11-18](https://registry.npmjs.org/husky)                           |
| jsdom                       | 29.1.1   | [2026-04-30](https://registry.npmjs.org/jsdom)                           |
| lint-staged                 | 17.6.2   | [2026-11-22](https://registry.npmjs.org/lint-staged)                     |
| minisearch                  | 7.2.0    | [2025-09-16](https://registry.npmjs.org/minisearch)                      |
| node                        | 26.15.0  | [2026-12-10](https://registry.npmjs.org/node)                            |
| pino                        | 10.4.0   | [2026-10-02](https://registry.npmjs.org/pino)                            |
| pnpm                        | 11.25.0  | [2026-08-29](https://registry.npmjs.org/pnpm)                            |
| prettier                    | 3.10.1   | [2026-11-12](https://registry.npmjs.org/prettier)                        |
| radix-ui                    | 1.8.1    | [2026-10-12](https://registry.npmjs.org/radix-ui)                        |
| react                       | 19.3.1   | [2026-10-14](https://registry.npmjs.org/react)                           |
| react-dom                   | 19.3.1   | [2026-10-14](https://registry.npmjs.org/react-dom)                       |
| tailwindcss                 | 3.4.19   | [2025-12-10](https://registry.npmjs.org/tailwindcss)                     |
| tsx                         | 4.21.0   | [2025-11-30](https://registry.npmjs.org/tsx)                             |
| typescript                  | 6.0.3    | [2026-04-16](https://registry.npmjs.org/typescript)                      |
| typescript-eslint           | 8.74.0   | [2026-11-23](https://registry.npmjs.org/typescript-eslint)               |
| ulid                        | 3.0.2    | [2025-11-30](https://registry.npmjs.org/ulid)                            |
| vaul                        | 1.1.1    | [2024-10-29](https://registry.npmjs.org/vaul)                            |
| vite                        | 8.4.0    | [2026-11-26](https://registry.npmjs.org/vite)                            |
| vite-plugin-pwa             | 2.0.0    | [2026-10-03](https://registry.npmjs.org/vite-plugin-pwa)                 |
| vitest                      | 5.1.2    | [2026-11-25](https://registry.npmjs.org/vitest)                          |
| @use-gesture/react          | 10.3.1   | [2024-03-21](https://registry.npmjs.org/@use-gesture%2Freact)            |
| date-fns                    | 4.4.0    | [2026-05-29](https://registry.npmjs.org/date-fns)                        |
| lucide-react                | 1.84.0   | [2026-11-29](https://registry.npmjs.org/lucide-react)                    |
| zustand                     | 5.1.0    | [2026-11-06](https://registry.npmjs.org/zustand)                         |
| zod                         | 4.6.7    | [2026-10-12](https://registry.npmjs.org/zod)                             |

The browser suite checks the application manifest, icons, service worker, offline reload and catalog access. Actual installation on the target NAS remains an owner check.
