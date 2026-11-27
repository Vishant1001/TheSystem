import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Phase 2.5, N5: the native Android shell (ADR-11). It ships the built dist/
 * (from `vite build --mode android`, see scripts/android-apk.mjs) and never
 * loads a remote URL, so the web code and the native plugins always match and
 * the app opens offline. Updating = rebuild the APK and reinstall.
 */
const config: CapacitorConfig = {
  // Changing this makes a different app on the phone (it would not update this one).
  appId: 'com.thesystem.app',
  appName: 'THE SYSTEM',
  webDir: 'dist',
  // The WebView's own background before the first paint: the abyss, never white.
  backgroundColor: '#05070D',
  android: {
    // The APK talks only to the hosted Supabase project over https.
    allowMixedContent: false,
  },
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

export default config;
