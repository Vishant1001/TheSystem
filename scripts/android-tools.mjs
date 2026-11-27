/**
 * Shared by the Android scripts (android-apk.mjs, android-emulator.mjs): run
 * commands, and find Android Studio's JDK and the Android SDK without any
 * global install or PATH change.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

export const ROOT = resolve(import.meta.dirname, '..');
export const ANDROID = resolve(ROOT, 'android');
export const WINDOWS = process.platform === 'win32';
const STUDIO_JBR = 'C:\\Program Files\\Android\\Android Studio\\jbr';
const DEFAULT_SDK = resolve(process.env.LOCALAPPDATA ?? '', 'Android', 'Sdk');

export function fail(script, message) {
  console.error(`\n${script}: ${message}\n`);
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

export function run(command, args, options = {}) {
  const line = commandLine(command, args);
  console.log(`\n> ${line}`);
  const result = spawnSync(line, { stdio: 'inherit', shell: true, ...options });
  if (result.status !== 0) fail('android', `"${line}" failed.`);
}

export function output(command, args, options = {}) {
  const line = commandLine(command, args);
  const result = spawnSync(line, { cwd: ROOT, encoding: 'utf8', shell: true, ...options });
  if (result.status !== 0) fail('android', `"${line}" failed: ${result.stderr}`);
  return result.stdout.trim();
}

/** Gradle needs JDK 17+: prefer JAVA_HOME, else Android Studio's bundled JBR. */
export function androidEnv(extra = {}) {
  const env = { ...process.env, ...extra };
  if (!env.JAVA_HOME && existsSync(STUDIO_JBR)) env.JAVA_HOME = STUDIO_JBR;
  if (!env.JAVA_HOME)
    fail('android', "JAVA_HOME is not set and Android Studio's JBR was not found.");
  if (!env.ANDROID_HOME && existsSync(DEFAULT_SDK)) env.ANDROID_HOME = DEFAULT_SDK;
  if (!env.ANDROID_HOME) {
    fail('android', 'ANDROID_HOME is not set and the default Android SDK was not found.');
  }
  return env;
}

export function gradlew() {
  return resolve(ANDROID, WINDOWS ? 'gradlew.bat' : 'gradlew');
}

/** A tool from the newest installed build-tools (apksigner, aapt). */
export function buildTool(env, name) {
  const buildTools = resolve(env.ANDROID_HOME, 'build-tools');
  const latest = (existsSync(buildTools) ? readdirSync(buildTools).sort() : []).at(-1);
  if (latest === undefined) {
    fail('android', 'no Android build-tools installed (Android Studio > SDK Manager).');
  }
  const file = WINDOWS ? (name === 'apksigner' ? 'apksigner.bat' : `${name}.exe`) : name;
  return resolve(buildTools, latest, file);
}

export function adb(env) {
  return resolve(env.ANDROID_HOME, 'platform-tools', WINDOWS ? 'adb.exe' : 'adb');
}
