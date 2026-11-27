// The real Web Push sender: VAPID + RFC 8291 payload encryption via
// jsr:@negrel/webpush (step 0, question 4). Maps the library's outcome to the
// handler's SendResult: 404/410 "gone" means the subscription is pruned.
import * as webpush from '@negrel/webpush';
import type { SendResult, StoredSubscription } from './handler.ts';

export async function createSender(options: {
  vapidKeysJson: string;
  contactInformation: string;
}): Promise<
  (subscription: StoredSubscription, payload: string, ttlSeconds: number) => Promise<SendResult>
> {
  const vapidKeys = await webpush.importVapidKeys(JSON.parse(options.vapidKeysJson), {
    extractable: false,
  });
  const server = await webpush.ApplicationServer.new({
    contactInformation: options.contactInformation,
    vapidKeys,
  });

  // ttlSeconds: how long the push service may hold the message (dispatcher).
  return async (subscription, payload, ttlSeconds) => {
    try {
      await server
        .subscribe({
          endpoint: subscription.endpoint,
          keys: { p256dh: subscription.p256dh, auth: subscription.auth },
        })
        .pushTextMessage(payload, { ttl: ttlSeconds });
      return { ok: true };
    } catch (error) {
      if (error instanceof webpush.PushMessageError) {
        const status = error.response.status;
        return { ok: false, gone: error.isGone() || status === 404 || status === 410, status };
      }
      return { ok: false, gone: false, status: null };
    }
  };
}
