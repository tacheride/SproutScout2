# Background notifications

See [setup](../README.md#background-notifications) for enabling a device. The server checks on startup and at each minute boundary. Only signed-in accounts with active device subscriptions participate. A saved preference applies on the next check. The server uses synced records, so changes queued on an offline device take effect after sync.

Under **More → Weather & alerts**, save a live forecast location on this device. In Notifications, select **Background frost alerts** and choose **Copy weather location and threshold** to fill the form once. The threshold appears in Fahrenheit. You can also enter separate values. Review the coordinates before choosing **Save notification preferences**, which shares them with your server for background checks. Later weather edits stay independent. Copying alone leaves account preferences and browser permissions unchanged.

## Timing and delivery

- The default digest time is 08:00 in the garden timezone. The server counts tasks due that day after snoozes, including recurring work. It skips completed and deleted tasks and work assigned to someone else. The summary lists up to three titles. If the server misses the scheduled minute, it skips that day’s digest.
- The default frost threshold is 32 °F. Live checks share the in-memory three-hour forecast cache with in-app weather, including unsuccessful attempts. Restarting clears this cache. Manual lows stay on the device. Setting `WEATHER_ENABLED=false` pauses background frost checks and leaves morning digests available.
- Forecasts cover 48 hours. Each night runs from local noon to the following noon. A cold forecast can trigger a warning even without known sensitive crops. Shared tasks require at-risk plantings and use the same ID as the in-app warning. Completing or deleting a task prevents it from being recreated. Changing a threshold does not resend an alert for the same night.
- The server records an alert before contacting the push service to avoid duplicates after timeouts or restarts. Delivery is best effort. Failed sends are not retried. Check Plan and local conditions directly when frost is possible.

## Troubleshooting

If permission is blocked, change it in the device or browser settings. If a session expired or the browser removed a subscription, sign in again and check **More → Notifications**. Use the same app origin as your existing garden. LAN HTTP can still run the garden app without Web Push.

The server generates a VAPID key pair on first startup. Keep the database and backups private. Restoring an older server backup can restore previous subscriptions and delivery history. Avoid running two copies of the same database with live notification delivery enabled.

## Local verification

Run `pnpm exec vitest run apps/server/src/notifications.test.ts apps/server/src/push.test.ts apps/web/src/notifications/push-worker.test.ts` for simulated clocks, weather, push transport and notification clicks. The mobile test in `tests/e2e/notifications.spec.ts` uses a mocked browser subscription. These checks do not contact a live push provider.
