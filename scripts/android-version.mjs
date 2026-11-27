/**
 * The Android version code (N5 review). Android installs an APK over the
 * installed one only if its version code is not lower. A code taken from the
 * git history could go down after a rebase or squash; one taken from the
 * clock cannot. It counts seconds since VERSION_EPOCH: minutes would give two
 * builds in the same minute the same code (a cached Gradle build takes
 * seconds), and seconds stay below Android's limit until 2092.
 */

/** 2026-01-01T00:00:00Z: before the first APK, fixed forever. */
export const VERSION_EPOCH_MS = Date.UTC(2026, 0, 1);

/** The highest version code Google Play and the package installer accept. */
export const MAX_VERSION_CODE = 2_100_000_000;

export function versionCodeAt(date) {
  const code = Math.floor((date.getTime() - VERSION_EPOCH_MS) / 1000);
  if (!Number.isFinite(code) || code < 1) {
    throw new Error(`The clock reads ${date.toISOString()}, before the version epoch.`);
  }
  if (code > MAX_VERSION_CODE) throw new Error("Version code past Android's limit.");
  return code;
}
