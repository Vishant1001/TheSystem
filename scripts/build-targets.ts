/**
 * Which Supabase project a build may talk to (vite.config.ts), as plain
 * functions so the rules are tested (build-targets.test.ts).
 *
 * - Release builds (Vercel production, `--mode android`) must reach the hosted
 *   project. .env.local points at the local stack, and a bundle wired to
 *   127.0.0.1 installs fine and then fails on every phone: refuse it.
 * - The emulator build (`--mode android-emulator`, N6+) is the opposite: it
 *   must reach the LOCAL stack, which the Android emulator sees at 10.0.2.2
 *   (its alias for the host's loopback). It is never used for release.
 * - Every other build (dev, `npm run build`, preview) is left alone.
 */

export const ANDROID_MODE = 'android';
export const ANDROID_EMULATOR_MODE = 'android-emulator';
/** The Android emulator's address for the host computer's 127.0.0.1. */
export const EMULATOR_HOST_LOOPBACK = '10.0.2.2';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '0.0.0.0']);

/** Builds of the Android app: neither registers a service worker. */
export function isAndroidMode(mode: string): boolean {
  return mode === ANDROID_MODE || mode === ANDROID_EMULATOR_MODE;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

export interface SupabaseTarget {
  mode: string;
  url: string;
  anonKey: string;
  /** True on Vercel's builders (VERCEL=1). */
  onVercel: boolean;
}

/**
 * The Supabase URL to bake into this build, or an error explaining why the
 * build must not happen.
 */
export function supabaseUrlForBuild({ mode, url, anonKey, onVercel }: SupabaseTarget): string {
  const host = hostOf(url);
  const local = LOCAL_HOSTS.has(host);

  if (mode === ANDROID_EMULATOR_MODE) {
    if (!local || anonKey === '') {
      throw new Error(
        'Refusing an emulator build: it runs against the local stack only. VITE_SUPABASE_URL in ' +
          `.env.local must be the local stack (npx supabase start). Got URL "${url || '(empty)'}".`,
      );
    }
    const target = new URL(url);
    target.hostname = EMULATOR_HOST_LOOPBACK;
    return target.origin;
  }

  const release = mode === ANDROID_MODE || (onVercel && mode === 'production');
  // A release must be https: that also rules out 10.0.2.2 and LAN addresses.
  const hosted = host !== '' && !local && url.startsWith('https://');
  if (release && (!hosted || anonKey === '')) {
    const where =
      mode === ANDROID_MODE
        ? 'Refusing an Android build: VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY must be set in ' +
          '.env.android.local (see docs/android.md)'
        : 'Refusing a Vercel production build: VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY must be ' +
          'set in the Vercel project (Settings > Environment Variables)';
    throw new Error(
      `${where} and point at the hosted Supabase project. Got URL "${url || '(empty)'}".`,
    );
  }
  return url;
}
