import { describe, expect, it } from 'vitest';
import { capacitorConfig } from '../capacitor.config';
import {
  ANDROID_EMULATOR_MODE,
  ANDROID_MODE,
  isAndroidMode,
  supabaseUrlForBuild,
} from './build-targets';

const LOCAL = 'http://127.0.0.1:54321';
const HOSTED = 'https://abcdefgh.supabase.co';
const build = (mode: string, url: string, onVercel = false, anonKey = 'anon') =>
  supabaseUrlForBuild({ mode, url, anonKey, onVercel });

describe('release Android build (--mode android)', () => {
  it('keeps the hosted URL', () => {
    expect(build(ANDROID_MODE, HOSTED)).toBe(HOSTED);
  });

  it('refuses the local stack, an empty URL or a missing anon key', () => {
    // 10.0.2.2 and LAN addresses: a release must be https and hosted.
    for (const url of [
      LOCAL,
      'http://localhost:54321',
      'http://10.0.2.2:54321',
      'http://192.168.1.20:54321',
      '',
    ]) {
      expect(() => build(ANDROID_MODE, url)).toThrow(/Refusing an Android build/);
    }
    expect(() => build(ANDROID_MODE, HOSTED, false, '')).toThrow(/Refusing an Android build/);
  });
});

describe('emulator build (--mode android-emulator)', () => {
  it('points the local stack at the emulator host alias 10.0.2.2', () => {
    expect(build(ANDROID_EMULATOR_MODE, LOCAL)).toBe('http://10.0.2.2:54321');
    expect(build(ANDROID_EMULATOR_MODE, 'http://localhost:54321')).toBe('http://10.0.2.2:54321');
  });

  it('refuses a hosted URL: it is never a release', () => {
    expect(() => build(ANDROID_EMULATOR_MODE, HOSTED)).toThrow(/local stack only/);
    expect(() => build(ANDROID_EMULATOR_MODE, '')).toThrow(/local stack only/);
  });
});

describe('other builds', () => {
  it('Vercel production refuses the local stack; local web builds are untouched', () => {
    expect(() => build('production', LOCAL, true)).toThrow(/Refusing a Vercel production build/);
    expect(build('production', HOSTED, true)).toBe(HOSTED);
    expect(build('production', LOCAL, false)).toBe(LOCAL);
    expect(build('development', LOCAL, false)).toBe(LOCAL);
  });

  it('only the Android modes drop the service worker', () => {
    expect(isAndroidMode(ANDROID_MODE)).toBe(true);
    expect(isAndroidMode(ANDROID_EMULATOR_MODE)).toBe(true);
    expect(isAndroidMode('production')).toBe(false);
  });
});

describe('Capacitor config', () => {
  it('release: https scheme, no cleartext, no remote URL', () => {
    const release = capacitorConfig('release');
    expect(release.server).toBeUndefined();
    expect(release.android?.allowMixedContent).toBe(false);
  });

  it('emulator: http scheme and cleartext, for the local stack only', () => {
    expect(capacitorConfig('emulator').server).toEqual({ androidScheme: 'http', cleartext: true });
  });
});
