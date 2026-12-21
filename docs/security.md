# SproutScout security checklist

This checklist covers the local server and browser implementation. It does not certify a specific deployment.

## Server controls

- [x] Only the first local registration can establish an owner. Later accounts require an active invitation. Owners alone can issue replacement codes. The server chooses the household from the invitation and never accepts a role from the browser.
- [x] Passwords use scrypt with a random 16-byte salt, N = 32768, r = 8, p = 1 and a 64-byte key. Login compares fixed-length keys in constant time. Login limits apply to both normalized email and source address for a 15-minute window. Counters are in memory and reset on restart.
- [x] The server stores session token hashes. Session cookies are HttpOnly and SameSite=Lax. HTTPS requests set Secure. A 90-day session renews at most once a day. Logout revokes that session.
- [x] Private writes require the matching browser Origin. Protected routes require a live session. Registration and login establish sessions. The public forecast proxy accepts coordinates and does not modify household records.
- [x] Household scope comes from the session for records, operation history, streams, photos, member lists and assignments. Stream events announce cursors only. Each calendar link is a separate read credential for the household calendar. Rotation revokes the previous URL.
- [x] API bodies are limited to 1 MiB, with a 15 MiB allowance on JPEG uploads. New uploads must decode as JPEG within 50 million pixels. The server uses Sharp to re-encode them without EXIF data. Thumbnails require the same household access as full photos. Operations and field values are schema checked. A failed batch rolls back.
- [x] Content Security Policy limits scripts, connections and workers to the app origin. Local photo previews use blob and data images. Inline styles support the map and responsive layout. Embedding, plugins and base URL overrides are blocked. Responses disable content sniffing and referrer disclosure.
- [x] Request logs record the route template, method, status and duration. Error logs omit request bodies, raw URLs, query strings, headers and exception details. Automated checks exercise origin rejection, headers, size limits and sensitive data exclusion.
- [x] Push subscriptions are session-scoped. The server validates endpoint patterns and keys before registration. Protect SQLite backups containing the private VAPID key, subscription credentials and opted-in forecast locations. Notification previews can expose task and crop names on a locked device.

## Operating a private server

Create the owner on a trusted network before making the server reachable by others. Use HTTPS. Enable trusted proxy mode only behind a proxy you control that sets the original scheme and client address and preserves the public host. Exclude calendar URLs and credentials from proxy logs. Keep the app and database private.

Each household member can edit shared records. Code rotation prevents new joins with the old code and does not remove existing members. Use a distinct OS or browser profile for each person. Signing out stops sync and leaves local records readable. Protect browser profiles and all unencrypted ZIPs and [server snapshots](server-backups.md). Restoring a server snapshot also restores the session and calendar credentials it contained.

## Verification

Run `pnpm check` with disposable test data. Server coverage includes `garden-sync.test.ts`, `calendar-feed.test.ts` and `backup.test.ts`. The mobile tests in `sync.spec.ts` and `household.spec.ts` exercise separate browser profiles, reconnection and assignment history.
