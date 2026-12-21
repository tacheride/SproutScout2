const planUrl = new URL('/plan', self.location.origin).href;

self.addEventListener('push', (event) => {
  let payload;
  try {
    payload = event.data?.json();
  } catch {
    return;
  }
  if (
    !payload ||
    typeof payload.title !== 'string' ||
    typeof payload.body !== 'string' ||
    typeof payload.tag !== 'string'
  )
    return;
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      tag: payload.tag,
      icon: '/icons/sprout-192.png',
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const plan = windows.find((window) => window.url === planUrl);
      if (plan) {
        await plan.focus();
        return;
      }
      const existing = windows.find(
        (window) => new URL(window.url).origin === self.location.origin,
      );
      if (existing) {
        const navigated = await existing.navigate(planUrl).catch(() => null);
        if (navigated) {
          await navigated.focus();
          return;
        }
      }
      await self.clients.openWindow(planUrl);
    })(),
  );
});
