# Subscribe to the garden calendar

Enable Device sync in **More** and wait for the first sync. Under **Calendar
subscription**, choose **Copy calendar link**. In your calendar app, add a
subscription by URL and paste the link. On a server using HTTP, SproutScout may
show a selectable address for you to copy manually.

The feed publishes all-day events for synced, dated tasks and planting milestones.
On startup and daily, the server fills the next 30 garden-local days of recurring
tasks, even when all browsers are closed. Existing occurrences keep their edits,
completion status and deletions. Your calendar app controls when it refreshes. The calendar app or its subscription
service needs to be able to reach the SproutScout address. If SproutScout is only
reachable on your LAN, use a calendar app that can fetch the link on that network.

Treat the link like a password. Anyone who has it can read the feed. Use **Rotate
link** to revoke access through the current link and issue a new one. Replace the
link in each calendar app after rotating. A calendar app that already downloaded
events may keep a copy.
