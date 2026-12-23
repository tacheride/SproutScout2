# Long-term and multi-device checks

Run `pnpm check` from the repository root. Browser tests use temporary servers, isolated browser storage and generated accounts. Leave port 4173 free and run one Playwright invocation at a time.

| Scenario                                                       | What the test verifies                                                                                                                                                                                                                                                            |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Two devices](../tests/e2e/sync.spec.ts)                       | Independent offline frost warnings converge on one completed task. A photo upload whose reply is lost retries the same ID after reload. A second browser can open the original photo. The suite also covers duplicate harvests, stale undo, restarts and restored server history. |
| [Recurring work](../apps/server/src/recurrence.test.ts)        | Sixty simulated daily runs without a browser visit produce exactly one new occurrence per day. Replaying each run adds none. The next pull and calendar feed include the expected dates.                                                                                          |
| [Daylight saving](../apps/server/src/notifications.test.ts)    | A Chicago digest skips a nonexistent spring minute and sends once during the repeated autumn hour. The push transport is simulated.                                                                                                                                               |
| [Five growing seasons](../apps/web/src/backup/archive.test.ts) | A ZIP restores 50 plantings, 250 linked entries and 250 distinct synthetic photo payloads into an empty database. The test compares every byte. It does not measure camera image decoding or device memory limits.                                                                |
| [Accessibility](../tests/e2e/accessibility.spec.ts)            | Axe checks representative onboarding, yard, designer, library, plant detail, plan, journal and settings screens for serious and critical WCAG 2.0 and 2.1 A and AA findings. The [gallery](../tests/e2e/gallery.spec.ts) has separate theme checks.                               |

## Physical phone checklist

Playwright emulates a Pixel 7 and an iPhone 13. Record the revision, OS, browser, installation mode and results separately for each real phone. Use a disposable household and a trusted HTTPS test origin. Keep the same origin throughout.

1. [Install the app](deploy.md) on each phone. Launch from the home screen and confirm **More → About** reports offline readiness. Join the same test household on both devices.
2. With VoiceOver or TalkBack, navigate from the yard to a bed, choose a crop, review its placement, then open Plan, Journal and More. Check labels, focus return after closing dialogs and access to controls with large text.
3. In airplane mode, add a journal entry with a camera photo. Confirm the queue in **More → Household** survives closing and reopening the app. Reconnect, foreground the app and verify one entry and a readable full photo on the other phone.
4. Complete the same harvest offline on both phones with different weights. Reconnect one at a time. Confirm one harvest, retained photos and a weight review on both devices.
5. For a test environment with [push enabled](notifications.md), opt in on one device and schedule a digest for a due task. Lock the phone. Verify a single delivery, opening Plan on tap, and no further delivery after disabling the subscription.
