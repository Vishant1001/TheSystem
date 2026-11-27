import { describe, expect, it } from 'vitest';
import { MAX_VERSION_CODE, VERSION_EPOCH_MS, versionCodeAt } from './android-version.mjs';

describe('Android version code (N5 review)', () => {
  it('counts seconds since 2026-01-01 UTC', () => {
    expect(new Date(VERSION_EPOCH_MS).toISOString()).toBe('2026-01-01T00:00:00.000Z');
    expect(versionCodeAt(new Date('2026-01-01T00:00:01Z'))).toBe(1);
    expect(versionCodeAt(new Date('2026-11-27T12:00:00Z'))).toBe(28_555_200);
  });

  it('strictly increases between two builds in a row, even inside one minute', () => {
    const first = new Date('2026-11-27T12:00:10Z');
    const second = new Date(first.getTime() + 1000);
    expect(versionCodeAt(second)).toBeGreaterThan(versionCodeAt(first));
  });

  it('never depends on git history: the same instant gives the same code', () => {
    const at = new Date('2027-03-01T08:30:00Z');
    expect(versionCodeAt(at)).toBe(versionCodeAt(new Date(at.getTime())));
  });

  it('refuses a clock before the epoch, and stays under Android’s limit until 2092', () => {
    expect(() => versionCodeAt(new Date('2025-12-31T23:59:59Z'))).toThrow(
      /before the version epoch/,
    );
    expect(versionCodeAt(new Date('2092-07-01T00:00:00Z'))).toBeLessThan(MAX_VERSION_CODE);
    expect(() => versionCodeAt(new Date('2093-01-01T00:00:00Z'))).toThrow(/limit/);
  });
});
