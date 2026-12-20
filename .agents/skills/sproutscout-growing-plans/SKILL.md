---
name: sproutscout-growing-plans
description: Change SproutScout planting schedules, generated tasks or Calendar behavior while keeping previews, saved plans and task reconciliation consistent.
---

# Trace a planting change through the app

Read [Growing Plans](../../../docs/plant-task-plan.md) and the relevant [task and calendar rules](../../../docs/phase-3.md). Start with a concrete planting, method, garden timezone, season and frost dates. Identify whether it uses legacy dates, a saved Growing Plan, succession or a block.

1. Trace suggestions and edits in `apps/web/src/garden/growing.ts`, saved dates and generated tasks in `growingTasks.ts`, and batch writes in `scheduleBatch.ts`. Inspect `packages/core/src/tasks.ts` for legacy generation and reconciliation. Keep previews, Tasks and Calendar on the same dates.
2. Distinguish garden-local dates from display zones. Indoor sowing, direct sowing and purchased starts have different anchors. Keep explicitly fixed dates fixed when linked dates move. Preserve missing-data prompts. A removal date alone does not imply harvest.
3. For a new rule, check the shared settings schema, stable rule key, task type, plan icon and detail, skip/edit behavior, reconciliation and old saved rows. Snapshot timing inputs when future catalog changes would alter existing plans. Germination uses one reminder at the start of the expected window, only for seeded plans with saved evidence.
4. Respect shared bed prep by area and ISO week. Preserve completed and manually edited tasks. Check snoozes and skipped tasks explicitly. Keep automatic backfill additive. Save linked edits and history atomically and reject stale previews.

Test changed paths in `apps/web/src/garden/growing.test.ts`, core task or calendar tests, and the relevant `tests/e2e/growing.spec.ts` or `tests/e2e/plan.spec.ts`. Exercise one reschedule, repeated reconciliation, undo and reload. Check old plans for unintended reminders.
