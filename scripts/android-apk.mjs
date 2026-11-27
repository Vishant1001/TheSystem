/**
 * npm run android:apk (Phase 2.5, N5): a signed release APK of the current
 * code, ready to install on the phone. See docs/android.md for the one-time
 * setup (Android Studio, .env.android.local, the keystore).
 *
 * 1. Checks android/keystore.properties and that the keystore lives outside
 *    the repo (Phase 2.5 hard rule).
 * 2. Builds the web app in the android mode (hosted Supabase, no service
 *    worker) and copies it into the Android project with the release
 *    Capacitor config (cap sync).
 * 3. Runs Gradle assembleRelease with a version code from the clock
 *    (android-version.mjs), so each new APK installs over the last one.
 * 4. Verifies the APK: signed, and no cleartext (the emulator build's
 *    setting must never reach a release).
 */
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import {
  ANDROID,
  ROOT,
  androidEnv,
  buildTool,
  fail as failWith,
  gradlew,
  output,
  run,
} from './android-tools.mjs';
import { versionCodeAt } from './android-version.mjs';

const KEYSTORE_PROPERTIES = resolve(ANDROID, 'keystore.properties');
const APK = resolve(ANDROID, 'app/build/outputs/apk/release/app-release.apk');
const SYNCED_CONFIG = resolve(ANDROID, 'app/src/main/assets/capacitor.config.json');
const fail = (message) => failWith('android:apk', message);

/** Only the four keys signing needs; the values are never printed. */
function checkKeystoreProperties() {
  if (!existsSync(KEYSTORE_PROPERTIES)) {
    fail(
      'android/keystore.properties is missing. Create the release keystore and that file ' +
        'first: docs/android.md, "Step 2" and "Step 3".',
    );
  }
  const properties = Object.fromEntries(
    readFileSync(KEYSTORE_PROPERTIES, 'utf8')
      .split(/\r?\n/)
      .filter((line) => line.trim() !== '' && !line.trim().startsWith('#'))
      .map((line) => {
        const at = line.indexOf('=');
        return [line.slice(0, at).trim(), line.slice(at + 1).trim()];
      }),
  );
  for (const key of ['storeFile', 'storePassword', 'keyAlias', 'keyPassword']) {
    if (!properties[key]) fail(`android/keystore.properties has no ${key}.`);
  }
  // Gradle reads backslash escapes in .properties files: use forward slashes.
  const storeFile = properties.storeFile.replaceAll('\\\\', '\\');
  if (!isAbsolute(storeFile)) fail('storeFile must be an absolute path to the keystore.');
  if (!existsSync(storeFile)) fail('the keystore named in storeFile does not exist.');
  if (!relative(ROOT, storeFile).startsWith('..')) {
    fail('the keystore must live outside the repo folder (Phase 2.5 hard rule).');
  }
}

checkKeystoreProperties();
const env = androidEnv();

// 2. The web app for the APK: hosted Supabase (vite.config.ts refuses anything
// else), no service worker, and the release Capacitor config.
run('npx', ['vite', 'build', '--mode', 'android'], { cwd: ROOT });
for (const file of ['sw.js', 'registerSW.js']) {
  if (existsSync(resolve(ROOT, 'dist', file))) {
    fail(`dist/${file} exists: the APK must not register a service worker.`);
  }
}
const { CAPACITOR_TARGET: _ignored, ...releaseEnv } = process.env;
run('npx', ['cap', 'sync', 'android'], { cwd: ROOT, env: releaseEnv });
const synced = JSON.parse(readFileSync(SYNCED_CONFIG, 'utf8'));
if (synced.server !== undefined)
  fail('the synced Capacitor config has a server block (emulator?).');

// 3. A version code from the clock, so every build installs over the last one
// (git history can shrink); the name says which commit.
const packageVersion = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8')).version;
const versionCode = versionCodeAt(new Date());
const dirty = output('git', ['status', '--porcelain']) === '' ? '' : '-dirty';
const versionName = `${packageVersion}+${output('git', ['rev-parse', '--short', 'HEAD'])}${dirty}`;
run(
  gradlew(),
  ['assembleRelease', `-PappVersionCode=${versionCode}`, `-PappVersionName=${versionName}`],
  { cwd: ANDROID, env },
);

// 4. Signed, and no cleartext, or nothing.
if (!existsSync(APK)) fail('Gradle finished but app-release.apk is missing (unsigned build?).');
const manifest = output(buildTool(env, 'aapt'), ['dump', 'xmltree', APK, 'AndroidManifest.xml'], {
  env,
});
if (/usesCleartextTraffic\(0x[0-9a-f]+\)=\(type 0x12\)0xffffffff/.test(manifest)) {
  fail('the APK allows cleartext http: the emulator setting reached a release. Not signed off.');
}
run(buildTool(env, 'apksigner'), ['verify', '--print-certs', APK], { cwd: ROOT, env });
console.log(`\nSigned APK ${versionName} (version code ${String(versionCode)}):\n  ${APK}\n`);
console.log('Install it on the phone: docs/android.md, "Step 5" and "Step 6".\n');
