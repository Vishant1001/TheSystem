import { describe, expect, it } from 'vitest';
import type { BrowserSubscription } from '../../platform';
import {
  disableThisDevice,
  enableThisDevice,
  releaseOnSignOut,
  syncThisDevice,
  type DeviceRecord,
  type PushLifecycleDeps,
} from './pushLifecycle';

const KEY = 'server-key';
const A = 'hunter-a';
const B = 'hunter-b';

/** A fake browser, server and storage that record what happened. */
function harness(options: {
  existing?: { endpoint: string; serverKey?: string | null } | null;
  record?: DeviceRecord | null;
  serverFails?: boolean;
}) {
  const log: string[] = [];
  let counter = 0;
  let record = options.record ?? null;
  const make = (endpoint: string, serverKey: string | null): BrowserSubscription => ({
    endpoint,
    p256dh: 'p',
    auth: 'a',
    serverKey,
    unsubscribe: () => {
      log.push(`unsubscribe ${endpoint}`);
      current = null;
      return Promise.resolve(true);
    },
  });
  let current: BrowserSubscription | null =
    options.existing === undefined || options.existing === null
      ? null
      : make(options.existing.endpoint, options.existing.serverKey ?? KEY);

  const deps: PushLifecycleDeps = {
    serverKey: KEY,
    deviceLabel: 'Chrome · Windows',
    browser: {
      current: () => Promise.resolve(current),
      subscribe: (key) => {
        counter += 1;
        current = make(`https://push.test/new-${String(counter)}`, key);
        log.push(`subscribe ${current.endpoint}`);
        return Promise.resolve(current);
      },
    },
    store: {
      read: () => record,
      write: (next) => {
        record = next;
      },
    },
    server: {
      register: (subscription, label) => {
        log.push(`register ${subscription.endpoint} (${label})`);
        return Promise.resolve();
      },
      removeByEndpoint: (endpoint) => {
        log.push(`remove ${endpoint}`);
        return options.serverFails === true
          ? Promise.reject(new Error('offline'))
          : Promise.resolve();
      },
    },
  };
  return { deps, log, record: () => record };
}

describe('enabling this device', () => {
  it('subscribes when the browser has no subscription, registers it, remembers the hunter', async () => {
    const h = harness({});
    const result = await enableThisDevice(h.deps, A);
    expect(result).toEqual({ receiving: true, endpoint: 'https://push.test/new-1' });
    expect(h.log).toEqual([
      'subscribe https://push.test/new-1',
      'register https://push.test/new-1 (Chrome · Windows)',
    ]);
    expect(h.record()).toEqual({ userId: A, endpoint: 'https://push.test/new-1' });
  });

  it('reuses an existing subscription made with the same key', async () => {
    const h = harness({ existing: { endpoint: 'https://push.test/old' } });
    await enableThisDevice(h.deps, A);
    expect(h.log).toEqual(['register https://push.test/old (Chrome · Windows)']);
  });

  it('replaces a subscription made with another key (VAPID key changed)', async () => {
    const h = harness({ existing: { endpoint: 'https://push.test/old', serverKey: 'old-key' } });
    await enableThisDevice(h.deps, A);
    expect(h.log).toEqual([
      'unsubscribe https://push.test/old',
      'subscribe https://push.test/new-1',
      'register https://push.test/new-1 (Chrome · Windows)',
    ]);
  });
});

describe('syncing on app start', () => {
  it('does nothing when the subscription and the record agree', async () => {
    const h = harness({
      existing: { endpoint: 'https://push.test/e1' },
      record: { userId: A, endpoint: 'https://push.test/e1' },
    });
    expect(await syncThisDevice(h.deps, A)).toEqual({
      receiving: true,
      endpoint: 'https://push.test/e1',
    });
    expect(h.log).toEqual([]);
  });

  it('registers the new endpoint when the browser rotated the subscription', async () => {
    const h = harness({
      existing: { endpoint: 'https://push.test/rotated' },
      record: { userId: A, endpoint: 'https://push.test/e1' },
    });
    await syncThisDevice(h.deps, A);
    expect(h.log).toEqual(['register https://push.test/rotated (Chrome · Windows)']);
    expect(h.record()).toEqual({ userId: A, endpoint: 'https://push.test/rotated' });
  });

  it('re-subscribes when the browser dropped the subscription', async () => {
    const h = harness({ record: { userId: A, endpoint: 'https://push.test/e1' } });
    expect((await syncThisDevice(h.deps, A)).receiving).toBe(true);
    expect(h.log).toEqual([
      'subscribe https://push.test/new-1',
      'register https://push.test/new-1 (Chrome · Windows)',
    ]);
  });

  it("drops another hunter's leftover subscription and never registers it", async () => {
    const h = harness({
      existing: { endpoint: 'https://push.test/e1' },
      record: { userId: B, endpoint: 'https://push.test/e1' },
    });
    expect(await syncThisDevice(h.deps, A)).toEqual({ receiving: false });
    expect(h.log).toEqual(['unsubscribe https://push.test/e1']);
    expect(h.record()).toBeNull();
  });

  it('drops a subscription the app has no record of', async () => {
    const h = harness({ existing: { endpoint: 'https://push.test/unknown' } });
    expect(await syncThisDevice(h.deps, A)).toEqual({ receiving: false });
    expect(h.log).toEqual(['unsubscribe https://push.test/unknown']);
  });

  it('stays off when this hunter never enabled this device', async () => {
    const h = harness({});
    expect(await syncThisDevice(h.deps, A)).toEqual({ receiving: false });
    expect(h.log).toEqual([]);
  });
});

describe('switching this device off', () => {
  it('removes the row, unsubscribes the browser and forgets the record', async () => {
    const h = harness({
      existing: { endpoint: 'https://push.test/e1' },
      record: { userId: A, endpoint: 'https://push.test/e1' },
    });
    expect(await disableThisDevice(h.deps)).toEqual({ receiving: false });
    expect(h.log).toEqual(['remove https://push.test/e1', 'unsubscribe https://push.test/e1']);
    expect(h.record()).toBeNull();
  });
});

describe('sign-out (N2 approval: the subscription leaves with the hunter)', () => {
  it('removes the row, then ends the browser subscription', async () => {
    const h = harness({
      existing: { endpoint: 'https://push.test/e1' },
      record: { userId: A, endpoint: 'https://push.test/e1' },
    });
    await releaseOnSignOut(h.deps);
    expect(h.log).toEqual(['remove https://push.test/e1', 'unsubscribe https://push.test/e1']);
    expect(h.record()).toBeNull();
  });

  it('still ends the browser subscription when the server cannot be reached', async () => {
    const h = harness({
      existing: { endpoint: 'https://push.test/e1' },
      record: { userId: A, endpoint: 'https://push.test/e1' },
      serverFails: true,
    });
    await expect(releaseOnSignOut(h.deps)).rejects.toThrow('offline');
    expect(h.log).toEqual(['remove https://push.test/e1', 'unsubscribe https://push.test/e1']);
    expect(h.record()).toBeNull();
  });

  it('does nothing when this browser has no subscription', async () => {
    const h = harness({});
    await releaseOnSignOut(h.deps);
    expect(h.log).toEqual([]);
  });
});
