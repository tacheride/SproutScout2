// @vitest-environment node
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, test, vi } from 'vitest';

const source = readFileSync(new URL('../../public/push-worker.js', import.meta.url), 'utf8');
const origin = 'https://garden.example.test';
const planUrl = origin + '/plan';

type ClientWindow = {
  url: string;
  navigate: (url: string) => Promise<ClientWindow | null>;
  focus: () => Promise<void>;
};

function worker() {
  const events = new EventTarget();
  const showNotification = vi.fn();
  const matchAll = vi.fn<() => Promise<ClientWindow[]>>().mockResolvedValue([]);
  const openWindow = vi.fn();
  runInNewContext(source, {
    URL,
    self: {
      addEventListener: events.addEventListener.bind(events),
      registration: { showNotification },
      clients: { matchAll, openWindow },
      location: { origin },
    },
  });
  const dispatch = async (type: string, properties: object) => {
    const waits: Promise<unknown>[] = [];
    events.dispatchEvent(
      Object.assign(new Event(type), properties, {
        waitUntil: (completion: Promise<unknown>) => waits.push(completion),
      }),
    );
    await Promise.all(waits);
  };
  return { dispatch, showNotification, matchAll, openWindow };
}

test('a valid push displays the title, body and tag from the server', async () => {
  const { dispatch, showNotification } = worker();
  const payload = { title: 'Frost alert', body: 'Low of 29°F tonight.', tag: 'frost-2026-12-20' };
  await dispatch('push', { data: { json: () => payload } });
  expect(showNotification).toHaveBeenCalledWith(payload.title, {
    body: payload.body,
    tag: payload.tag,
    icon: '/icons/sprout-192.png',
  });
});

test('push with malformed JSON or missing fields does not show a notification', async () => {
  const { dispatch, showNotification } = worker();
  await dispatch('push', { data: { json: () => JSON.parse('!') } });
  await dispatch('push', { data: { json: () => ({ title: 'Frost alert' }) } });
  expect(showNotification).not.toHaveBeenCalled();
});

test('clicking a notification focuses an open Plan tab', async () => {
  const { dispatch, matchAll, openWindow } = worker();
  const plan = { url: planUrl, navigate: vi.fn(), focus: vi.fn() };
  matchAll.mockResolvedValue([plan]);
  const close = vi.fn();
  await dispatch('notificationclick', { notification: { close } });
  expect(close).toHaveBeenCalledOnce();
  expect(plan.focus).toHaveBeenCalledOnce();
  expect(plan.navigate).not.toHaveBeenCalled();
  expect(openWindow).not.toHaveBeenCalled();
});

test('clicking a notification opens Plan in an existing app window when available', async () => {
  const { dispatch, matchAll, openWindow } = worker();
  const plan = { url: planUrl, navigate: vi.fn(), focus: vi.fn() };
  const app = { url: origin + '/more', navigate: vi.fn().mockResolvedValue(plan), focus: vi.fn() };
  matchAll.mockResolvedValue([app]);
  await dispatch('notificationclick', { notification: { close: vi.fn() } });
  expect(app.navigate).toHaveBeenCalledWith(planUrl);
  expect(plan.focus).toHaveBeenCalledOnce();
  expect(openWindow).not.toHaveBeenCalled();
});

test('clicking a notification opens a new Plan window if no app window can be used', async () => {
  const { dispatch, matchAll, openWindow } = worker();
  const app = {
    url: origin,
    navigate: vi.fn().mockRejectedValue(new Error('Window closed')),
    focus: vi.fn(),
  };
  matchAll.mockResolvedValue([app]);
  await dispatch('notificationclick', { notification: { close: vi.fn() } });
  expect(openWindow).toHaveBeenCalledWith(planUrl);
});
