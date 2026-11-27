/**
 * Web Push secrets (Phase 2.5): a VAPID key pair and the dispatch shared
 * secret, generated with Node's own crypto. Shared by the local setup
 * (notifications-local-setup.mjs) and the hosted one
 * (notifications-hosted-keys.mjs). Nothing here prints or stores anything.
 */
import { generateKeyPairSync, randomBytes } from 'node:crypto';

function base64url(buffer) {
  return Buffer.from(buffer).toString('base64url');
}

/** A fresh P-256 VAPID pair as JWKs (what send-push imports) and a 256-bit secret. */
export function generatePushSecrets() {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  return {
    vapidKeys: {
      publicKey: publicKey.export({ format: 'jwk' }),
      privateKey: privateKey.export({ format: 'jwk' }),
    },
    dispatchSecret: base64url(randomBytes(32)),
  };
}

/**
 * The PUBLIC application server key browsers subscribe with: 0x04 || x || y,
 * base64url. Safe to publish (VITE_VAPID_PUBLIC_KEY).
 */
export function applicationServerKey(vapidKeys) {
  return base64url(
    Buffer.concat([
      Buffer.from([4]),
      Buffer.from(vapidKeys.publicKey.x, 'base64url'),
      Buffer.from(vapidKeys.publicKey.y, 'base64url'),
    ]),
  );
}

/** The function's env file: VAPID_KEYS, VAPID_SUBJECT, DISPATCH_SECRET. */
export function functionEnvFile(header, secrets, subject) {
  return [
    header,
    `VAPID_KEYS=${JSON.stringify(secrets.vapidKeys)}`,
    `VAPID_SUBJECT=${subject}`,
    `DISPATCH_SECRET=${secrets.dispatchSecret}`,
    '',
  ].join('\n');
}
