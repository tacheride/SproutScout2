# Garden data on the server

Garden edits start in IndexedDB for the current browser and origin. Only households
that enable sync send their edits to SQLite. Keep [browser ZIP backups](backup-restore.md)
for local work and [server backups](server-backups.md) for synced data.

## Synced households

The HTTP handlers in `apps/server/src/garden-sync.ts` authenticate requests and
scope them to one household. `garden-operations.ts` applies accepted operations
to the current records in `sync_rows` and records changes in `ops`. Older clients pull the log in sequence order. Current clients
request `/api/sync/pull?view=rows` with the same cursor. Each page returns up
to 100 current records by default in the browser, including tombstones and
field clocks. A new browser starts at zero. On reconnect the same query
returns only records changed since its last committed cursor. `sync-history.ts` checks the history and cursor so a
restored database can be detected on reconnect.

Migration 0007 indexes each household's records by the sequence of their
last operation. It backfills existing rows from the log. An SQLite trigger
maintains the index after every append, including reconciliation corrections.
Write the row before its operations in the same transaction. Changes between
pages can move a row forward. The browser keeps the latest copy per row.
Compaction applies to transfers only. The server retains the operation log
for idempotent retries, history checks and devices using the original API.

IndexedDB version 6 stages each pull under a separate temporary ID. The
browser downloads previews for the final journal references, then merges
records in batches of 100 inside one transaction. It checks pending edits and
the session again before publishing the changes and cursor together. A failed
pull leaves the previous garden visible. Temporary data is removed after each
attempt. Later pulls also clear abandoned runs older than a day. A large
first sync needs temporary browser storage for the incoming rows and previews.

Calendar feeds, recurring tasks and [notifications](notifications.md) use
`garden-records.ts`. Each read selects the tables needed by that feature in one
SQLite snapshot. It validates records with the shared sync schemas, checks row
identity and groups active records by garden. A deleted area hides its plantings
and area tasks. The morning digest retains task IDs for deleted occurrences so
it can distinguish dismissed work from instances awaiting creation.

The notification scheduler first reads garden time zones. It loads tasks at
digest time and rechecks gardens and crops after fetching a cold forecast.
Frost protection and recurring tasks use the same operation writer as device
edits. The writer checks existing IDs under a write lock, including deleted
tasks, to preserve dismissals and edits across retries.

## Older databases

`legacy-gardens.ts` isolates the older relational garden and task tables.
Standalone legacy households retain their recurring jobs and location lookup.
Once a household has a synced garden row, even a deleted one, those legacy
paths stop for that household. This prevents duplicate scheduled work and
keeps old locations from resurfacing. Existing rows remain in place. No data
migration or table removal is required.
