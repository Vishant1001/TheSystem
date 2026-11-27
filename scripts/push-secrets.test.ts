import { describe, expect, it } from 'vitest';
import { applicationServerKey, functionEnvFile, generatePushSecrets } from './push-secrets.mjs';

describe('Web Push secrets (N8)', () => {
  const secrets = generatePushSecrets();

  it('makes a P-256 VAPID pair as JWKs; only the private one carries d', () => {
    expect(secrets.vapidKeys.publicKey).toMatchObject({ kty: 'EC', crv: 'P-256' });
    expect(secrets.vapidKeys.publicKey.d).toBeUndefined();
    expect(typeof secrets.vapidKeys.privateKey.d).toBe('string');
  });

  it('the public application server key is 65 bytes, uncompressed, base64url', () => {
    const key = applicationServerKey(secrets.vapidKeys);
    const bytes = Buffer.from(key, 'base64url');
    expect(key).not.toMatch(/[+/=]/);
    expect(bytes).toHaveLength(65);
    expect(bytes[0]).toBe(4);
    // It never contains private key material.
    expect(key).not.toContain(String(secrets.vapidKeys.privateKey.d));
  });

  it('a 256-bit dispatch secret, different every time', () => {
    expect(Buffer.from(secrets.dispatchSecret, 'base64url')).toHaveLength(32);
    expect(generatePushSecrets().dispatchSecret).not.toBe(secrets.dispatchSecret);
  });

  it('the function env file holds exactly the three settings send-push reads', () => {
    const lines = functionEnvFile('# header', secrets, 'mailto:x@example.com').split('\n');
    expect(lines.map((line) => line.split('=')[0])).toEqual([
      '# header',
      'VAPID_KEYS',
      'VAPID_SUBJECT',
      'DISPATCH_SECRET',
      '',
    ]);
  });
});
