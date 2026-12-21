# Phase 3 tasks and calendar

Run `pnpm check` for the integrated checks. The [throttled pan benchmark](designer-performance.md) runs separately from the browser tests.

## Which tasks appear today

The map and Today dashboard show unassigned work and tasks assigned to the
current gardener. Without a household identity they show all garden tasks.
Plan and Calendar keep the full household view. The morning digest uses the
same personal filter and includes only work due today. Today also shows overdue
and upcoming work.

The shared calendar rules use the later of the due date and the snooze date
in the garden timezone. Completing a task restores its original date for
display. Calendar downloads and subscriptions keep the original due date.
Recurring templates stay out of the lists. If the morning digest runs before
an occurrence is created, it can project that day's work. An existing instance
or deletion takes precedence.

Today harvest estimates and frost warnings use the same outdoor dates.
The transplant date takes precedence over sowing. A removal date includes
that day. Without one, an annual's harvest end closes its outdoor window.
Perennials can still need frost protection after harvest. Both weather paths
apply household care overrides before checking frost tolerance.

## How changes are saved

- P3-01 and P3-02 use the core generator and a single IndexedDB transaction for each planting batch, including fill, copy and removal. A task and its planting share a history command. Each row gets its own validated outbox operation. Review date or method changes before saving. If the underlying schedule changed while the dialog was open, the batch fails and the user can reopen the preview.
- Completed and individually edited tasks stay unchanged. Moving a task separately marks it user-edited and clears its snooze. Moving a bed bar shifts all of that planting's dates together. Moving a calendar event shifts its specific date. Confirming a planting change recalculates the affected tasks.
- New generated tasks use the planting and rule to determine their ID. Shared bed preparation uses the garden and the area/week preparation rule. Existing IDs remain valid. Background checks leave removed reminders alone. A deliberate schedule change can restore an eligible reminder with its earlier ID and assignment.
- New harvest completions link one journal entry to the originating task. Multiple offline completions share that entry. The server retains both sets of photos and flags differing weights for review. Earlier entries with no task link and independent journal entries stay separate.
- The Plan tab fills in missing generated tasks for existing gardens, including older plantings. A care override can unlock additional tasks. This automatic pass only adds missing rows. The full edit flow handles updates and removals.
- P3-03 provides filters, swipe and button actions, long-press selection and bulk completion. A completed harvest creates a linked journal entry with optional weight normalized to grams. Undo reverses both changes. The [local journal](../README.md#journal-and-harvests) also saves optional photos in that transaction and shows previous harvest entries.
- P3-04 stores a manual template with a restricted RRULE. Daily, every N days, chosen weekdays and monthly schedules expand for today and the next 29 garden-local dates. Months lacking the requested day are skipped. Stable occurrence IDs prevent duplicates on repeated runs. The browser runs on open and the server runs at startup and every 24 hours. Browser and server data remain separate until Phase 4 sync.

## Verification

- `tests/e2e/garden.spec.ts` covers tomato schedule previews, undo, P3-07 sticky bed labels, P3-08 bar dragging and P3-10 missing maturity hints after a care override.
- `tests/e2e/plan.spec.ts` covers offline completion, snoozing, bulk actions, recurrence, harvest logging, task rescheduling, export, accessibility and mobile screenshots. The P3-06 snapshots are in [Chromium](../tests/e2e/snapshots/chromium-mobile/) and [WebKit](../tests/e2e/snapshots/webkit-mobile/).
- P3-05 date tests in `packages/core/src/calendar.test.ts` cover timezone boundaries, leap days, frost dates and occupancy. P3-09 in `packages/core/src/ical.test.ts` parses the exported file with ical.js, including UTF-8 folding and inclusive harvest dates. The Plan download uses original due dates and stable UIDs. See the [subscribed calendar feed](calendar-feed.md) for ongoing updates.
