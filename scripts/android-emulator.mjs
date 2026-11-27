/**
 * npm run android:emulator (Phase 2.5, N6+): a DEBUG build of the app against
 * the LOCAL stack, installed and launched on a running Android emulator. For
 * emulator verification only: never a release, never on a phone.
 *
 * - `vite build --mode android-emulator`: .env.local's local Supabase URL,
 *   rewritten to 10.0.2.2 (the emulator's name for this computer); refused if
 *   .env.local points anywhere else (scripts/build-targets.ts).
 * - `cap sync` with CAPACITOR_TARGET=emulator: http scheme + cleartext, which
 *   the local stack needs. The next `npm run android:apk` syncs the release
 *   config again and refuses an APK that still allows cleartext.
 * - Gradle assembleDebug (debug key, no keystore), adb install, launch.
 *
 * Several emulators running: set ANDROID_SERIAL (e.g. emulator-5556) first.
 */
import { resolve } from 'node:path';
import { ANDROID, ROOT, adb, androidEnv, gradlew, run } from './android-tools.mjs';
import { versionCodeAt } from './android-version.mjs';

const APK = resolve(ANDROID, 'app/build/outputs/apk/debug/app-debug.apk');
const env = androidEnv();

run('npx', ['vite', 'build', '--mode', 'android-emulator'], { cwd: ROOT });
run('npx', ['cap', 'sync', 'android'], {
  cwd: ROOT,
  env: { ...env, CAPACITOR_TARGET: 'emulator' },
});
run(
  gradlew(),
  [
    'assembleDebug',
    `-PappVersionCode=${String(versionCodeAt(new Date()))}`,
    '-PappVersionName=emulator',
  ],
  { cwd: ANDROID, env },
);
run(adb(env), ['install', '-r', APK], { cwd: ROOT, env });
run(adb(env), ['shell', 'am', 'start', '-n', 'com.thesystem.app/.MainActivity'], {
  cwd: ROOT,
  env,
});
console.log('\nInstalled and launched on the emulator (local stack at 10.0.2.2).\n');
