// send-push (Phase 2.5, ADR-9): receives the batch dispatch_due_notifications
// posts once a minute when something is due, and delivers it by Web Push.
// Everything that touches the network or the database is injected, so the
// logic is tested without either (handler.test.ts).
import {
  NOTIFICATION_TYPES,
  notificationText,
  type NotificationType,
} from '../_shared/notification-text.ts';

export interface DueNotification {
  userId: string;
  type: NotificationType;
  gameDate: string;
  route: string;
  hoursLeft: number | null;
  trialTitle: string | null;
  /** Seconds a push service may hold it: never past the moment it stops being true. */
  ttlSeconds: number;
}

export interface StoredSubscription {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export type SendResult = { ok: true } | { ok: false; gone: boolean; status: number | null };

export interface Deps {
  /** The shared secret dispatch_due_notifications sends (Vault on the DB side). */
  dispatchSecret: string;
  finalHourMinutes: () => Promise<number>;
  subscriptionsFor: (userIds: string[]) => Promise<StoredSubscription[]>;
  send: (
    subscription: StoredSubscription,
    payload: string,
    ttlSeconds: number,
  ) => Promise<SendResult>;
  /** Record what happened: successes, failures, and gone subscriptions to delete. */
  recordResults: (results: {
    succeeded: string[];
    failed: string[];
    gone: string[];
  }) => Promise<void>;
}

/** Tap targets the service worker may open (step 0, question 6). */
const ROUTES = new Set(['/quests', '/log/workout']);
/** Web Push allows longer; the dispatcher caps at notifications.pushTtlMinutes. */
const MAX_TTL_SECONDS = 24 * 60 * 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Compares two strings in time that depends only on their lengths. */
export function sameSecret(given: string, expected: string): boolean {
  const a = new TextEncoder().encode(given);
  const b = new TextEncoder().encode(expected);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0 && expected.length > 0;
}

export function parseBatch(body: unknown): DueNotification[] | null {
  if (typeof body !== 'object' || body === null || !('notifications' in body)) return null;
  const list = (body as { notifications: unknown }).notifications;
  if (!Array.isArray(list)) return null;
  const parsed: DueNotification[] = [];
  for (const raw of list) {
    if (typeof raw !== 'object' || raw === null) return null;
    const item = raw as Record<string, unknown>;
    const type = NOTIFICATION_TYPES.find((candidate) => candidate === item.type);
    if (
      type === undefined ||
      typeof item.userId !== 'string' ||
      // It ends up in a PostgREST filter: only a UUID may pass.
      !UUID.test(item.userId) ||
      typeof item.gameDate !== 'string' ||
      typeof item.route !== 'string' ||
      !ROUTES.has(item.route) ||
      !(item.hoursLeft === null || typeof item.hoursLeft === 'number') ||
      // The dispatcher drops anything already past; a TTL is a positive whole number.
      typeof item.ttlSeconds !== 'number' ||
      !Number.isInteger(item.ttlSeconds) ||
      item.ttlSeconds < 1 ||
      item.ttlSeconds > MAX_TTL_SECONDS ||
      !(item.trialTitle === null || typeof item.trialTitle === 'string')
    ) {
      return null;
    }
    parsed.push({
      userId: item.userId,
      type,
      gameDate: item.gameDate,
      route: item.route,
      hoursLeft: item.hoursLeft,
      trialTitle: item.trialTitle,
      ttlSeconds: item.ttlSeconds,
    });
  }
  return parsed;
}

export function createHandler(deps: Deps): (request: Request) => Promise<Response> {
  return async (request) => {
    if (request.method !== 'POST') return json(405, { error: 'method not allowed' });

    const header = request.headers.get('Authorization') ?? '';
    const given = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : '';
    if (!sameSecret(given, deps.dispatchSecret)) return json(401, { error: 'unauthorized' });

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return json(400, { error: 'invalid json' });
    }
    const batch = parseBatch(body);
    if (batch === null) return json(400, { error: 'invalid batch' });
    if (batch.length === 0) return json(200, { sent: 0, failed: 0, pruned: 0 });

    const finalHourMinutes = await deps.finalHourMinutes();
    const subscriptions = await deps.subscriptionsFor([...new Set(batch.map((n) => n.userId))]);

    const jobs = batch.flatMap((notification) => {
      const { title, body: text } = notificationText(notification, finalHourMinutes);
      const payload = JSON.stringify({
        title,
        body: text,
        route: notification.route,
        // One notification per type and game day replaces, never stacks.
        tag: `${notification.type}:${notification.gameDate}`,
      });
      return subscriptions
        .filter((subscription) => subscription.user_id === notification.userId)
        .map((subscription) => ({ subscription, payload, ttl: notification.ttlSeconds }));
    });

    const outcomes = await Promise.all(
      jobs.map(async ({ subscription, payload, ttl }) => ({
        id: subscription.id,
        result: await deps.send(subscription, payload, ttl),
      })),
    );

    const succeeded = new Set<string>();
    const failed = new Set<string>();
    const gone = new Set<string>();
    for (const { id, result } of outcomes) {
      if (result.ok) succeeded.add(id);
      else if (result.gone) gone.add(id);
      else failed.add(id);
    }
    // A subscription that both worked and failed in one batch counts as working.
    for (const id of succeeded) failed.delete(id);
    await deps.recordResults({
      succeeded: [...succeeded],
      failed: [...failed],
      gone: [...gone],
    });

    return json(200, { sent: succeeded.size, failed: failed.size, pruned: gone.size });
  };
}
