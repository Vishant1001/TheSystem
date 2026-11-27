// send-push Edge Function (Phase 2.5, ADR-9). Wiring only: the logic is in
// handler.ts, the Web Push sender in webpush-sender.ts.
//
// Secrets (Edge Function secrets, never in the repo):
//   DISPATCH_SECRET   the shared secret, same value as the Vault secret
//                     notifications_dispatch_secret
//   VAPID_KEYS        {"publicKey": JWK, "privateKey": JWK}
//   VAPID_SUBJECT     contact for push services, e.g. mailto:you@example.com
// Provided by Supabase: SUPABASE_URL and the service key (SUPABASE_SECRET_KEYS,
// or the legacy SUPABASE_SERVICE_ROLE_KEY).
//
// JWT verification is off for this function (supabase/config.toml): the
// caller is the database, authenticated by DISPATCH_SECRET.
import { createHandler, type StoredSubscription } from './handler.ts';
import { createSender } from './webpush-sender.ts';

function env(name: string): string {
  const value = Deno.env.get(name);
  if (value === undefined || value === '') throw new Error(`send-push: missing ${name}`);
  return value;
}

function serviceKey(): string {
  const keys = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (keys !== undefined && keys !== '') {
    const parsed = JSON.parse(keys) as Record<string, string>;
    const key = parsed.default ?? Object.values(parsed)[0];
    if (key !== undefined) return key;
  }
  return env('SUPABASE_SERVICE_ROLE_KEY');
}

const baseUrl = env('SUPABASE_URL');
const key = serviceKey();
const headers: Record<string, string> = { apikey: key, 'Content-Type': 'application/json' };
// Legacy JWT keys also go in Authorization; the newer sb_secret_ keys do not.
if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;

async function rest(path: string, init: RequestInit = {}): Promise<Response> {
  const response = await fetch(`${baseUrl}/rest/v1/${path}`, {
    ...init,
    headers: { ...headers, ...(init.headers as Record<string, string> | undefined) },
  });
  if (!response.ok) {
    throw new Error(`send-push: ${path.split('?')[0]} -> ${String(response.status)}`);
  }
  return response;
}

const send = await createSender({
  vapidKeysJson: env('VAPID_KEYS'),
  contactInformation: env('VAPID_SUBJECT'),
});

Deno.serve(
  createHandler({
    dispatchSecret: env('DISPATCH_SECRET'),
    finalHourMinutes: async () => {
      const rows = (await (await rest('game_config?key=eq.notifications&select=value')).json()) as {
        value: { finalHourMinutesBeforeRollover: number };
      }[];
      const minutes = rows[0]?.value.finalHourMinutesBeforeRollover;
      if (minutes === undefined) throw new Error('send-push: game_config.notifications missing');
      return minutes;
    },
    subscriptionsFor: async (userIds) =>
      (await (
        await rest(
          `push_subscriptions?select=id,user_id,endpoint,p256dh,auth&user_id=in.(${userIds.join(',')})`,
        )
      ).json()) as StoredSubscription[],
    send,
    recordResults: async ({ succeeded, failed, gone }) => {
      await rest('rpc/record_push_results', {
        method: 'POST',
        body: JSON.stringify({ p_succeeded: succeeded, p_failed: failed, p_gone: gone }),
      });
    },
  }),
);
