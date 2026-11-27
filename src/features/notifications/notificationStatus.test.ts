import { describe, expect, it } from 'vitest';
import { systemCopy } from '../../copy/system';
import { GAME_CONFIG, morningTimeAllowed } from '../../game';
import { base64urlToBytes, bytesToBase64url } from '../../platform/base64url';
import { deviceLabel } from './deviceLabel';
import { deviceStatus, morningBounds, receiveStep } from './notificationStatus';

type Availability = 'available' | 'unsupported' | 'not-configured';
type Permission = 'granted' | 'denied' | 'prompt' | 'unsupported';
const web = (availability: Availability, permission: Permission, receiving: boolean) =>
  deviceStatus({ delivery: 'web-push', availability, permission, receiving });
// The Android app: no Web Push (availability is always "unsupported" there).
const app = (permission: Permission) =>
  deviceStatus({ delivery: 'local', availability: 'unsupported', permission, receiving: false });

describe('status line', () => {
  it('browser: maps availability, permission and subscription to one status', () => {
    expect(web('available', 'granted', true)).toBe('receiving');
    expect(web('available', 'granted', false)).toBe('allowedNotHere');
    expect(web('available', 'prompt', false)).toBe('prompt');
    expect(web('available', 'denied', false)).toBe('denied');
    expect(web('unsupported', 'prompt', false)).toBe('unsupported');
    expect(web('available', 'unsupported', false)).toBe('unsupported');
    expect(web('not-configured', 'granted', false)).toBe('notConfigured');
  });

  it('Android app: allowed means receiving (local notifications, no subscription)', () => {
    expect(app('granted')).toBe('receiving');
    expect(app('prompt')).toBe('prompt');
    expect(app('denied')).toBe('denied');
    expect(receiveStep(app('prompt'))).toBe('explainThenAsk');
    expect(systemCopy.notificationSettings.fix.deniedApp).toContain('Android Settings');
  });

  it('has a line for every status, and a fix for blocked and unsupported', () => {
    for (const status of [
      'receiving',
      'allowedNotHere',
      'prompt',
      'denied',
      'unsupported',
      'notConfigured',
    ] as const) {
      expect(systemCopy.notificationSettings.status[status].length).toBeGreaterThan(0);
    }
    expect(systemCopy.notificationSettings.fix.denied).toContain('Allow');
  });
});

describe('permission is asked only after the explanation', () => {
  it('explains first when not asked yet; subscribes silently when already allowed', () => {
    expect(receiveStep('prompt')).toBe('explainThenAsk');
    expect(receiveStep('allowedNotHere')).toBe('subscribe');
  });

  it('never prompts when blocked, unsupported, not configured or already receiving', () => {
    for (const status of ['denied', 'unsupported', 'notConfigured', 'receiving'] as const) {
      expect(receiveStep(status)).toBe('none');
    }
  });
});

describe('morning time bounds', () => {
  it('quotes the same bounds morningTimeAllowed enforces', () => {
    const { from, until } = morningBounds();
    expect(from).toBe(`0${String(GAME_CONFIG.dayRollover.startHour)}:00`);
    expect(morningTimeAllowed(from)).toBe(true);
    expect(morningTimeAllowed(until)).toBe(true);
    const [hour = 0, minute = 0] = until.split(':').map(Number);
    const after = `${String(hour + 1).padStart(2, '0')}:00`;
    expect(minute).toBe(59);
    expect(morningTimeAllowed(after)).toBe(false);
  });
});

describe('device label', () => {
  it('names common browsers and systems', () => {
    const fallback = systemCopy.notificationSettings.unnamedDevice;
    expect(
      deviceLabel(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        fallback,
      ),
    ).toBe('Chrome · Windows');
    expect(
      deviceLabel(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
        fallback,
      ),
    ).toBe('Edge · Windows');
    expect(
      deviceLabel(
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
        fallback,
      ),
    ).toBe('Chrome · Android');
    expect(
      deviceLabel(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
        fallback,
      ),
    ).toBe('Safari · iOS');
    expect(
      deviceLabel(
        'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
        fallback,
      ),
    ).toBe('Firefox · Linux');
    expect(deviceLabel('', fallback)).toBe(fallback);
  });

  it('fits the database limit (1 to 60 characters)', () => {
    expect(deviceLabel('Samsung SamsungBrowser/25.0 Android', 'x').length).toBeLessThanOrEqual(60);
  });
});

describe('base64url keys', () => {
  it('round-trips a 65-byte VAPID public key without padding', () => {
    const bytes = Uint8Array.from({ length: 65 }, (_, i) => (i * 37) % 256);
    const text = bytesToBase64url(bytes);
    expect(text).not.toMatch(/[+/=]/);
    expect(Array.from(base64urlToBytes(text))).toEqual(Array.from(bytes));
  });
});
