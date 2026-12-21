import { expect, it, vi } from 'vitest';
import { runSync, useStatus } from './engine.js';

vi.mock('@sproutscout/local-db', () => ({
  binding: async () => ({ householdId: 'home', token: 'device', cursor: 0 }),
  refreshHousehold: async () => {},
  getDeviceId: async () => 'device',
  db: {
    transaction: async () => {},
    device_state: { get: async () => undefined },
    gardens: { count: async () => 1 },
    outbox: { orderBy: () => ({ limit: () => ({ toArray: async () => [] }) }) },
  },
}));

it('recovers promptly when a poll lands during restart without an offline event', async () => {
  vi.useFakeTimers();
  const fetchMock = vi
    .fn()
    .mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockResolvedValueOnce(Response.json({ householdId: 'home' }))
    .mockResolvedValueOnce(Response.json({ ops: [], nextCursor: 0, hasMore: false }));
  vi.stubGlobal('fetch', fetchMock);
  const stop = runSync();
  try {
    await vi.advanceTimersByTimeAsync(0);
    expect(useStatus.getState().status).toBe('attention');
    await vi.advanceTimersByTimeAsync(3000);
    expect(useStatus.getState().message).toBe('');
    expect(useStatus.getState().status).toBe('synced');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  } finally {
    stop();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
