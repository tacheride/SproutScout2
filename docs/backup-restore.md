# Garden backup, restore and device sync

## Save a copy

Open **More → Garden backup** in the browser and at the address where your garden appears. Choose **Download garden backup** and check that the ZIP reached your downloads. More reminds you before the first download and after 30 days. The reminder tracks when the download started. Keep several dated copies on a separate drive. ZIP files are unencrypted and can contain private notes, photos and coordinates.

Version 1 includes the local profile, garden layouts and blocks, plantings, tasks, care overrides, journal, harvest weights, saved JPEGs and weather preferences. It includes deleted row markers. It leaves out account credentials, sync state, device identity, undo history, cached forecasts and the plant catalog. Keep the merged catalog on your server. A browser backup cannot rebuild it.

## Restore into a browser

1. Prefer an empty browser profile to inspect an old garden without affecting your working copy. Close other SproutScout tabs before replacing an existing garden. If connected, sign out under **More → Device sync** first.
2. Choose the original ZIP under **Garden backup**. Review the date, garden names, row counts and photo count. **Cancel restore** leaves your data alone.
3. **Replace garden** starts a separate safety download and replaces local records in one IndexedDB transaction. Check your downloads for the safety copy. The app cannot confirm that your browser saved it. Live weather stays off until you opt in again.
4. Check the map, tasks, overrides and a journal photo. A restored garden is an independent local copy. Restoring a ZIP does not roll back the server or change other devices. Use a fresh browser profile to reconnect to an existing synced garden.

The importer checks the format version, ZIP directory, sizes and checksums, row schemas, relationships and photo references. Keep the original ZIP intact. The app accepts its own stored ZIP format up to 512 MiB, with at most 10,000 entries and 16 MiB per entry including the garden JSON. Large gardens need extra working memory. If storage is tight, restore on a device with more space.

## Connect another device

Use your own SproutScout server on a trusted network. Create the owner account before allowing other devices to reach the server. The first registration claims the server. Email is a login identifier. There is no email delivery or self-service password reset. Save the password securely. Use HTTPS, particularly over Wi-Fi. HTTP transmits the login and garden data without encryption.

Start with the browser containing the original garden. Download a ZIP, choose **More → Device sync → Set up sync** and create the owner account. Wait for **Synced at**. On each additional device use the same server address reachable from that device and sign in under **More** before creating any local garden. A phone’s localhost points to the phone. Use the server’s LAN hostname or HTTPS address. A browser with a separate garden cannot join or silently merge it.

The first upload seeds the current records. Later edits queue locally and sync in the background while the app is open. The browser polls roughly every ten seconds, retries with backoff after failures and checks again on focus and reconnect. **Sync now** requests an immediate check. Keep the app open until it reports success, especially for large photo collections. Sign-out stops sync and retains browser data. Use a private device or a separate OS account because signing out does not lock the local garden.

- Layouts, blocks, plantings, care overrides, tasks, journal entries and photos sync. The owner’s initial profile supplies defaults on a new device. Later display preferences and weather configuration stay on each device. A frost task is a normal shared task.
- Each changed field has a clock. Independent edits to different fields merge. A later clock wins for the same field, including a list or nested object. Keep device clocks accurate. Deletion stays effective until an explicit later restore. Changes to the same field are not presented for manual conflict review.
- If sync needs attention, download a fresh ZIP before troubleshooting. Check the server address and network, sign in again if requested and use **Sync now**. Keep unsent changes in the original browser. Avoid clearing site data.
- The server stores accepted records, an operation log, account data, sessions and JPEG bytes in SQLite under the configured data directory. A deleted entry may still have historical records and photo bytes on the server. Protect the whole directory and server backups. Browser-only settings and unsent changes require a ZIP. Server updates must use the online SQLite backup and integrity checks in the local deployment runbook.

The browser ZIP is a manual snapshot. Sync can propagate mistakes across devices. Keep backups even when every device reports a successful sync.
