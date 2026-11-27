import { defineConfig } from 'vitest/config';
import { loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * The Android app (N5) is built with `vite build --mode android` from its own
 * gitignored .env.android.local, which overrides .env.local. It never
 * registers the service worker (step 0: the APK gets local notifications,
 * never Web Push).
 */
export const ANDROID_MODE = 'android';

/**
 * A production build on Vercel, and every Android build, must point at the
 * hosted Supabase project. .env.local points at the local stack, and if the
 * hosted values were ever missing the build would quietly ship a bundle wired
 * to 127.0.0.1 - which installs fine and then fails on every phone. Refuse it
 * instead. Local web production builds (npm run build, npm run preview) are
 * unaffected: VERCEL is only set on Vercel's builders.
 */
function assertHostedSupabase(mode: string): void {
  const onVercel = process.env.VERCEL === '1' && mode === 'production';
  if (!onVercel && mode !== ANDROID_MODE) return;

  // Real environment variables win over .env files, exactly as in Vite itself.
  const env = { ...loadEnv(mode, process.cwd(), 'VITE_'), ...process.env };
  const url = env.VITE_SUPABASE_URL ?? '';
  const key = env.VITE_SUPABASE_ANON_KEY ?? '';

  const local = ['localhost', '127.0.0.1', '[::1]', '0.0.0.0'];
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    host = '';
  }

  if (host === '' || local.includes(host) || key === '') {
    const where = onVercel
      ? 'Refusing a Vercel production build: VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY must be ' +
        'set in the Vercel project (Settings > Environment Variables)'
      : 'Refusing an Android build: VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY must be set in ' +
        '.env.android.local (see docs/android.md)';
    throw new Error(
      `${where} and point at the hosted Supabase project. Got URL "${url || '(empty)'}".`,
    );
  }
}

/**
 * Dev server only: `/supabase/*` is forwarded to the Supabase URL in
 * .env.local when that URL is the local stack. A phone on home WiFi opens the
 * dev server by the PC's LAN address; talking to the API through the same
 * origin avoids cross-origin and local-network blocks in mobile browsers, and
 * the phone never needs the stack's own ports (see src/lib/supabaseUrl.ts).
 */
export const SUPABASE_DEV_PROXY_PATH = '/supabase';

function localSupabaseProxy(mode: string) {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  let target: URL;
  try {
    target = new URL(env.VITE_SUPABASE_URL ?? '');
  } catch {
    return undefined;
  }
  if (!['localhost', '127.0.0.1', '[::1]'].includes(target.hostname)) return undefined;
  return {
    [SUPABASE_DEV_PROXY_PATH]: {
      target: target.origin,
      changeOrigin: true,
      rewrite: (path: string) => path.slice(SUPABASE_DEV_PROXY_PATH.length),
    },
  };
}

export default defineConfig(({ mode }) => {
  assertHostedSupabase(mode);

  return {
    server: {
      proxy: localSupabaseProxy(mode),
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        // The APK never registers a service worker: no registerSW.js, no sw.js.
        disable: mode === ANDROID_MODE,
        registerType: 'autoUpdate',
        injectRegister: 'auto',
        pwaAssets: { config: true },
        manifest: {
          id: '/',
          name: 'THE SYSTEM',
          short_name: 'SYSTEM',
          description: 'Hunter status, quests and daily logs.',
          lang: 'en',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'portrait',
          background_color: '#05070D',
          theme_color: '#05070D',
          categories: ['health', 'fitness', 'productivity'],
        },
        workbox: {
          // The plugin precaches manifest.webmanifest itself; listing it here too
          // produces conflicting precache entries and kills the whole precache.
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          navigateFallback: '/index.html',
          cleanupOutdatedCaches: true,
          inlineWorkboxRuntime: true,
          // Phase 2.5 (b3): push and notificationclick handlers, added to the
          // generated worker without taking over its caching.
          importScripts: ['push-handlers.js'],
          clientsClaim: true,
        },
        devOptions: {
          enabled: false,
        },
      }),
    ],
    test: {
      environment: 'node',
      include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts'],
    },
  };
});
