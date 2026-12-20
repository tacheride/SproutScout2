---
name: sproutscout-docker
description: Check the running SproutScout build or deploy an authorized local Docker Desktop update on Matt’s PC. Covers delegation, private catalog mounts, recovery and feature verification.
---

# Check or update SproutScout

Read the deployment sections of [AGENTS.md](../../../AGENTS.md). Use its PowerShell PATH setup in every Docker process, including host execution when the sandbox denies engine access.

## Choose the scope

- For a status request, inspect Compose status, host port, image ID, health, version and a distinguishing feature. A matching tag or catalog version alone cannot prove a UI revision. Report uncertainty without rebuilding or restarting.
- For an authorized deployment, the primary delegates the entire routine to one low-effort `gpt-6-luna` worker before any Docker commands. Follow the fallback in AGENTS.md if unavailable. Pass the target, working tree scope, approvals and reusable check results. The worker owns the steps below without further delegation. The primary reviews the evidence once.

## Update the local service

1. Identify the running image, actual mounts and intended changes, including uncommitted code. Complete outstanding validation before rollout.
2. Follow [Local merged catalog](../../../docs/docker.md#local-merged-catalog) after standard checks. They regenerate standard assets. Build the private catalog, verify both JSON versions, and retain the prior directory and override. Confirm Compose resolves the writable data mount and Matt’s read-only merged catalog. Stop on missing inputs, digest drift or unexpected mounts.
3. Before replacing an existing app, tag its running image and use SQLite’s online backup API. Verify integrity on the backup. Record both references and stop if either safeguard fails. Browser IndexedDB lives separately.
4. Use the cached native Compose rollout in AGENTS.md. If rollout fails, inspect health and logs, preserve the backup and report recovery options. Check migration compatibility before reverting an image. Never automatically restore over live data.
5. Check the running image, mapped URL, health, logs, `/healthz`, `/api/catalog/version` and `/api/catalog/full`. Parse JSON and compare version, plants and relations to the merged build. A stale server may return HTML with status 200. Verify the requested feature through the live app or served assets and identify which you checked.

Report image, URL, health, catalog version, feature evidence, validation exceptions, backup and rollback references.
