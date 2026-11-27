// Deno tests for send-push. Run: npm run test:functions
import * as webpush from '@negrel/webpush';
import vectors from '../_shared/notification-text-vectors.json' with { type: 'json' };
import { notificationText, type NotificationType } from '../_shared/notification-text.ts';
import {
  createHandler,
  parseBatch,
  sameSecret,
  type Deps,
  type SendResult,
  type StoredSubscription,
} from './handler.ts';
import { createSender } from './webpush-sender.ts';

// Two small asserts instead of a test library (no dependency beyond webpush).
function assert(condition: unknown, message = 'assertion failed'): asserts condition {
  if (!condition) throw new Error(message);
}
function assertEquals(actual: unknown, expected: unknown, message = ''): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${message}\n  actual:   ${a}\n  expected: ${e}`);
}

const SECRET = 'test-dispatch-secret';
const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';

function subscription(id: string, userId: string): StoredSubscription {
  return {
    id,
    user_id: userId,
    endpoint: `https://push.example.test/${id}`,
    p256dh: 'k',
    auth: 'a',
  };
}

interface Recorder {
  sent: { id: string; payload: Record<string, string>; ttl: number }[];
  results: { succeeded: string[]; failed: string[]; gone: string[] }[];
}

function fakeDeps(
  subscriptions: StoredSubscription[],
  outcome: (id: string) => SendResult = () => ({ ok: true }),
): { deps: Deps; recorder: Recorder } {
  const recorder: Recorder = { sent: [], results: [] };
  return {
    recorder,
    deps: {
      dispatchSecret: SECRET,
      finalHourMinutes: () => Promise.resolve(vectors.finalHourMinutes),
      subscriptionsFor: (userIds) =>
        Promise.resolve(subscriptions.filter((s) => userIds.includes(s.user_id))),
      send: (s, payload, ttl) => {
        recorder.sent.push({ id: s.id, payload: JSON.parse(payload), ttl });
        return Promise.resolve(outcome(s.id));
      },
      recordResults: (results) => {
        recorder.results.push(results);
        return Promise.resolve();
      },
    },
  };
}

function post(body: unknown, secret = SECRET): Request {
  return new Request('http://localhost/send-push', {
    method: 'POST',
    headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const warning = {
  userId: A,
  type: 'penalty_warning',
  gameDate: '2026-11-24',
  route: '/quests',
  hoursLeft: 4,
  trialTitle: null,
  fireAt: '2026-11-24T22:00:00Z',
  ttlSeconds: 3600,
};

Deno.test('shared text vectors: the same words as the app', () => {
  for (const { item, expected } of vectors.vectors) {
    assertEquals(
      notificationText({ ...item, type: item.type as NotificationType }, vectors.finalHourMinutes),
      expected,
    );
  }
});

Deno.test('refuses anything but POST, and a wrong or missing secret', async () => {
  const { deps, recorder } = fakeDeps([subscription('s1', A)]);
  const handle = createHandler(deps);
  assertEquals((await handle(new Request('http://localhost/send-push'))).status, 405);
  assertEquals((await handle(post({ notifications: [warning] }, 'wrong'))).status, 401);
  const noHeader = new Request('http://localhost/send-push', {
    method: 'POST',
    body: JSON.stringify({ notifications: [warning] }),
  });
  assertEquals((await handle(noHeader)).status, 401);
  assertEquals(recorder.sent.length, 0);
  assert(!sameSecret('', ''), 'an empty configured secret never matches');
});

Deno.test('rejects malformed batches: bad JSON, unknown type, route, non-UUID user', async () => {
  const { deps } = fakeDeps([]);
  const handle = createHandler(deps);
  const raw = new Request('http://localhost/send-push', {
    method: 'POST',
    headers: { Authorization: `Bearer ${SECRET}` },
    body: '{not json',
  });
  assertEquals((await handle(raw)).status, 400);
  for (const bad of [
    { ...warning, type: 'rest_over' },
    { ...warning, route: 'https://evil.example' },
    { ...warning, userId: `${A},${B}` },
    { ...warning, hoursLeft: '4' },
    // TTL: the dispatcher computes it; missing, zero, negative, fractional or absurd = refused.
    { ...warning, ttlSeconds: undefined },
    { ...warning, ttlSeconds: 0 },
    { ...warning, ttlSeconds: -5 },
    { ...warning, ttlSeconds: 60.5 },
    { ...warning, ttlSeconds: '60' },
    { ...warning, ttlSeconds: 86401 },
  ]) {
    assertEquals(parseBatch({ notifications: [bad] }), null, JSON.stringify(bad));
    assertEquals((await handle(post({ notifications: [bad] }))).status, 400);
  }
});

Deno.test(
  'sends each notification to every subscription of its hunter, in System voice',
  async () => {
    const { deps, recorder } = fakeDeps([
      subscription('s1', A),
      subscription('s2', A),
      subscription('s3', B),
    ]);
    const response = await createHandler(deps)(post({ notifications: [warning] }));
    assertEquals(response.status, 200);
    assertEquals(await response.json(), { sent: 2, failed: 0, pruned: 0 });
    assertEquals(recorder.sent.map((s) => s.id).sort(), ['s1', 's2']);
    assertEquals(recorder.sent[0]?.payload, {
      title: '[WARNING]',
      body: 'Daily quest incomplete. Penalty Zone in 4 hours.',
      route: '/quests',
      tag: 'penalty_warning:2026-11-24',
    });
    assertEquals(recorder.results, [{ succeeded: ['s1', 's2'], failed: [], gone: [] }]);
  },
);

Deno.test('passes the per-item TTL to the push service (boundary: 60 s, 1 s)', async () => {
  const { deps, recorder } = fakeDeps([subscription('s1', A)]);
  const finalHour = {
    ...warning,
    type: 'final_hour',
    hoursLeft: null,
    ttlSeconds: 60, // sent 1 minute before the rollover
  };
  const trial = {
    ...warning,
    type: 'trial_deadline',
    hoursLeft: null,
    trialTitle: 'Survival Trial',
    ttlSeconds: 1,
  };
  const response = await createHandler(deps)(post({ notifications: [warning, finalHour, trial] }));
  assertEquals(response.status, 200);
  assertEquals(
    recorder.sent.map((s) => [s.payload.tag, s.ttl]),
    [
      ['penalty_warning:2026-11-24', 3600],
      ['final_hour:2026-11-24', 60],
      ['trial_deadline:2026-11-24', 1],
    ],
  );
});

Deno.test('prunes gone subscriptions, counts failures, records successes', async () => {
  const { deps, recorder } = fakeDeps(
    [subscription('ok', A), subscription('gone', A), subscription('down', A)],
    (id) =>
      id === 'ok'
        ? { ok: true }
        : id === 'gone'
          ? { ok: false, gone: true, status: 410 }
          : { ok: false, gone: false, status: 500 },
  );
  const response = await createHandler(deps)(post({ notifications: [warning] }));
  assertEquals(await response.json(), { sent: 1, failed: 1, pruned: 1 });
  assertEquals(recorder.results, [{ succeeded: ['ok'], failed: ['down'], gone: ['gone'] }]);
});

Deno.test('a hunter without subscriptions, or an empty batch, sends nothing', async () => {
  const { deps, recorder } = fakeDeps([subscription('s3', B)]);
  const handle = createHandler(deps);
  assertEquals(await (await handle(post({ notifications: [warning] }))).json(), {
    sent: 0,
    failed: 0,
    pruned: 0,
  });
  assertEquals(await (await handle(post({ notifications: [] }))).json(), {
    sent: 0,
    failed: 0,
    pruned: 0,
  });
  assertEquals(recorder.sent.length, 0);
});

// ---------------------------------------------------------------------------
// The real library against a mocked push service on 127.0.0.1.
// ---------------------------------------------------------------------------
function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

async function browserKeys(): Promise<{ p256dh: string; auth: string }> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ]);
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  return { p256dh: base64url(raw), auth: base64url(crypto.getRandomValues(new Uint8Array(16))) };
}

Deno.test('the real sender: VAPID-signed, encrypted, TTL header, 410 maps to gone', async () => {
  const seen: {
    path: string;
    authorization: string;
    encoding: string;
    ttl: string;
    bytes: number;
  }[] = [];
  const server = Deno.serve({ hostname: '127.0.0.1', port: 0, onListen: () => {} }, async (req) => {
    const path = new URL(req.url).pathname;
    seen.push({
      path,
      authorization: req.headers.get('Authorization') ?? '',
      encoding: req.headers.get('Content-Encoding') ?? '',
      ttl: req.headers.get('TTL') ?? '',
      bytes: (await req.arrayBuffer()).byteLength,
    });
    return new Response(null, { status: path === '/gone' ? 410 : 201 });
  });
  try {
    const keys = await webpush.generateVapidKeys({ extractable: true });
    const send = await createSender({
      vapidKeysJson: JSON.stringify(await webpush.exportVapidKeys(keys)),
      contactInformation: 'mailto:test@example.invalid',
    });
    const base = `http://127.0.0.1:${String(server.addr.port)}`;
    const browser = await browserKeys();
    const payload = JSON.stringify({ title: '[WARNING]', body: 'x', route: '/quests', tag: 't' });

    assertEquals(
      await send({ id: 'a', user_id: A, endpoint: `${base}/ok`, ...browser }, payload, 60),
      {
        ok: true,
      },
    );
    assertEquals(
      await send({ id: 'b', user_id: A, endpoint: `${base}/gone`, ...browser }, payload, 60),
      { ok: false, gone: true, status: 410 },
    );
    assertEquals(seen.length, 2);
    for (const request of seen) {
      assert(request.authorization.startsWith('vapid '), request.authorization);
      assertEquals(request.encoding, 'aes128gcm');
      assertEquals(request.ttl, '60', 'the per-item TTL reaches the push service');
      assert(request.bytes > payload.length, 'the body is encrypted, not the plain payload');
    }
  } finally {
    await server.shutdown();
  }
});
