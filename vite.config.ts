import { defineConfig } from 'vitest/config';
import { loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { ANDROID_EMULATOR_MODE, isAndroidMode, supabaseUrlForBuild } from './scripts/build-targets';

/**
 * Which Supabase project this build may reach (scripts/build-targets.ts):
 * hosted only for Vercel production and `--mode android` (from the gitignored
 * .env.android.local, which overrides .env.local); the local stack, as seen
 * from the emulator at 10.0.2.2, for `--mode android-emulator`; unchanged for
 * everything else. Real environment variables win over .env files, exactly
 * as in Vite itself.
 */
function supabaseUrlFor(mode: string): string {
  const env = { ...loadEnv(mode, process.cwd(), 'VITE_'), ...process.env };
  return supabaseUrlForBuild({
    mode,
    url: env.VITE_SUPABASE_URL ?? '',
    anonKey: env.VITE_SUPABASE_ANON_KEY ?? '',
    onVercel: process.env.VERCEL === '1',
  });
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
  // Throws for a release build aimed at the local stack (and vice versa).
  const supabaseUrl = supabaseUrlFor(mode);

  return {
    // Only the emulator build rewrites the URL (127.0.0.1 -> 10.0.2.2).
    define:
      mode === ANDROID_EMULATOR_MODE
        ? { 'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(supabaseUrl) }
        : {},
    server: {
      proxy: localSupabaseProxy(mode),
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        // The APK never registers a service worker: no registerSW.js, no sw.js.
        disable: isAndroidMode(mode),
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
