---
name: sproutscout-verification
description: Run or recover SproutScout’s local pnpm, Vitest and Playwright checks on Windows for feature changes, release readiness or failed test runs.
---

# Verify a SproutScout change efficiently

Read the verification section of [AGENTS.md](../../../AGENTS.md) and current scripts in [package.json](../../../package.json). For an authorized deployment, the assigned deployment worker owns this work. Avoid duplicate runs.

1. Check `pnpm exec node -v` against the repository engine and use its pinned package manager. Distinguish a launcher warning from the runtime actually executing scripts.
2. Start with the changed behavior. Use `pnpm exec vitest run` with relevant test paths or `pnpm test:e2e` with a specific spec and project. Reserve the shared Playwright server and build output for one owner at a time. Use isolated test data.
3. For phase or cross-cutting work run `pnpm check`. This includes source verification, lint, types, coverage, build, bundle budget, the separate Chromium performance run and mobile Chromium and WebKit. Inspect current scripts for changes. Standard builds regenerate catalog assets. Follow the local catalog runbook after validation for authorized local updates.
4. On Matt’s machine, before browser checks in each PowerShell process use the installed browsers when available.

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path $env:USERPROFILE 'AppData\Local\ms-playwright'
```

If the sandbox cannot launch installed browsers, use the approved host execution path. Avoid unnecessary installs. For a failing test, retain the first error and trace, reproduce with the same project and test filter, and distinguish timing, environment and application failures. Fix at the narrowest level, then rerun the required checks for changed inputs. Never mask a failure by relaxing a threshold.

Report the revision or worktree tested, results by stage, any isolated rerun and what remains unverified. A passing retry does not erase the initial failure.
