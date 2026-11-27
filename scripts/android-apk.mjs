/**
 * npm run android:apk (Phase 2.5, N5): a signed release APK of the current
 * code, ready to install on the phone. See docs/android.md for the one-time
 * setup (Android Studio, .env.android.local, the keystore).
 *
 * 1. Checks android/keystore.properties and that the keystore lives outside
 *    the repo (Phase 2.5 hard rule).
 * 2. Builds the web app in the android mode (hosted Supabase, no service
 *    worker) and copies it into the Android project (cap sync).
 * 3. Runs Gradle assembleRelease with a version code from the clock
 *    (android-version.mjs), so each new APK installs over the last one.
 * 4. Verifies the APK signature and prints where the APK is.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import { versionCodeAt } from './android-version.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const ANDROID = resolve(ROOT, 'android');
const KEYSTORE_PROPERTIES = resolve(ANDROID, 'keystore.properties');
const APK = resolve(ANDROID, 'app/build/outputs/apk/release/app-release.apk');
const WINDOWS = process.platform === 'win32';
const STUDIO_JBR = 'C:\\Program Files\\Android\\Android Studio\\jbr';
const DEFAULT_SDK = resolve(process.env.LOCALAPPDATA ?? '', 'Android', 'Sdk');

function fail(message) {
  console.error(`\nandroid:apk: ${message}\n`);
  process.exit(1);
}

/**
 * One command line. On Windows, npx and the .bat tools only run through the
 * shell; every argument here is ours (no user input), quoted if it has spaces.
 */
function commandLine(command, args) {
  const quote = (part) => (part.includes(' ') ? `"${part}"` : part);
  return [command, ...args].map(quote).join(' ');
}

function run(command, args, options = {}) {
  const line = commandLine(command, args);
  console.log(`\n> ${line}`);
  const result = spawnSync(line, { stdio: 'inherit', shell: true, ...options });
  if (result.status !== 0) fail(`"${line}" failed.`);
}

function output(command, args) {
  const line = commandLine(command, args);
  const result = spawnSync(line, { cwd: ROOT, encoding: 'utf8', shell: true });
  if (result.status !== 0) fail(`"${line}" failed: ${result.stderr}`);
  return result.stdout.trim();
}

/** Only the four keys signing needs; the values are never printed. */
function readKeystoreProperties() {
  if (!existsSync(KEYSTORE_PROPERTIES)) {
    fail(
      'android/keystore.properties is missing. Create the release keystore and that file ' +
        'first: docs/android.md, "Signing key".',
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
  if (!existsSync(storeFile)) fail(`the keystore named in storeFile does not exist.`);
  if (!relative(ROOT, storeFile).startsWith('..')) {
    fail('the keystore must live outside the repo folder (Phase 2.5 hard rule).');
  }
  return properties;
}

/** Gradle needs JDK 17+: prefer JAVA_HOME, else Android Studio's bundled JBR. */
function gradleEnv() {
  const env = { ...process.env };
  if (!env.JAVA_HOME && existsSync(STUDIO_JBR)) env.JAVA_HOME = STUDIO_JBR;
  if (!env.JAVA_HOME) fail("JAVA_HOME is not set and Android Studio's JBR was not found.");
  if (!env.ANDROID_HOME && existsSync(DEFAULT_SDK)) env.ANDROID_HOME = DEFAULT_SDK;
  if (!env.ANDROID_HOME) fail('ANDROID_HOME is not set and the default Android SDK was not found.');
  return env;
}

function apksigner(env) {
  const buildTools = resolve(env.ANDROID_HOME, 'build-tools');
  const versions = existsSync(buildTools) ? readdirSync(buildTools).sort() : [];
  const latest = versions.at(-1);
  if (latest === undefined)
    fail('no Android build-tools installed (Android Studio > SDK Manager).');
  return resolve(buildTools, latest, WINDOWS ? 'apksigner.bat' : 'apksigner');
}

readKeystoreProperties();
const env = gradleEnv();

// 2. The web app for the APK: hosted Supabase (vite.config.ts refuses anything
// else) and no service worker.
run('npx', ['vite', 'build', '--mode', 'android'], { cwd: ROOT });
for (const file of ['sw.js', 'registerSW.js']) {
  if (existsSync(resolve(ROOT, 'dist', file)))
    fail(`dist/${file} exists: the APK must not register a service worker.`);
}
run('npx', ['cap', 'sync', 'android'], { cwd: ROOT });

// 3. A version code from the clock, so every build installs over the last one
// (git history can shrink); the name says which commit.
const packageVersion = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8')).version;
const versionCode = versionCodeAt(new Date());
const dirty = output('git', ['status', '--porcelain']) === '' ? '' : '-dirty';
const versionName = `${packageVersion}+${output('git', ['rev-parse', '--short', 'HEAD'])}${dirty}`;
run(
  resolve(ANDROID, WINDOWS ? 'gradlew.bat' : 'gradlew'),
  ['assembleRelease', `-PappVersionCode=${versionCode}`, `-PappVersionName=${versionName}`],
  { cwd: ANDROID, env },
);

// 4. Signed, or nothing.
if (!existsSync(APK)) fail('Gradle finished but app-release.apk is missing (unsigned build?).');
run(apksigner(env), ['verify', '--print-certs', APK], { cwd: ROOT, env });
console.log(`\nSigned APK ${versionName} (version code ${versionCode}):\n  ${APK}\n`);
console.log('Install it on the phone: docs/android.md, "Install and update".\n');
