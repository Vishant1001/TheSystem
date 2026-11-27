import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Phase 2.5, N5: the native Android shell (ADR-11). It ships the built dist/
 * (from `vite build --mode android`, see scripts/android-apk.mjs) and never
 * loads a remote URL, so the web code and the native plugins always match and
 * the app opens offline. Updating = rebuild the APK and reinstall.
 *
 * `cap sync` evaluates this file. With CAPACITOR_TARGET=emulator
 * (scripts/android-emulator.mjs only) the app is served as http://localhost
 * and may use cleartext http, because the local stack is plain http at
 * 10.0.2.2. A release sync never sets it, and scripts/android-apk.mjs refuses
 * an APK that allows cleartext.
 */
export type CapacitorTarget = 'release' | 'emulator';

export function capacitorConfig(target: CapacitorTarget): CapacitorConfig {
  return {
    // Changing this makes a different app on the phone (it would not update this one).
    appId: 'com.thesystem.app',
    appName: 'THE SYSTEM',
    webDir: 'dist',
    // The WebView's own background before the first paint: the abyss, never white.
    backgroundColor: '#05070D',
    android: {
      // The release APK talks only to the hosted Supabase project over https.
      allowMixedContent: false,
    },
    ...(target === 'emulator' ? { server: { androidScheme: 'http', cleartext: true } } : {}),
    plugins: {
      SystemBars: {
        // Android 15+ draws the app edge to edge; the abyss background shows
        // behind the bars, and the safe-area insets reach the CSS (pt-safe, pb-safe).
        insetsHandling: 'css',
        // Light icons on the dark abyss.
        style: 'DARK',
      },
    },
  };
}

export default capacitorConfig(
  process.env.CAPACITOR_TARGET === 'emulator' ? 'emulator' : 'release',
);
