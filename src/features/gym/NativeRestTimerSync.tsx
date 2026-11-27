import { useEffect } from 'react';
import { useNotificationPermission, useNotificationPrefs } from '../../lib/queries/notifications';
import { platform, type NativeRestTimerState } from '../../platform';
import { nativeRestRequest, reconcileRestTimer } from './nativeRestTimer';
import { applyNativeRestChange, readRestTimer, useRestTimer } from './restTimerStore';

/** Shade +15 s / Skip (or a rest that changed while the app was closed) -> the in-app timer. */
function applyNative(native: NativeRestTimerState | null): void {
  const change = reconcileRestTimer(readRestTimer(), native);
  if (change.kind !== 'keep') applyNativeRestChange(change);
}

function reconcileNow(): void {
  platform.restTimer
    .current()
    .then(applyNative)
    .catch(() => {
      // The native side could not be read: the in-app timer stays as it is.
    });
}

/**
 * N6, native app only (mounted by AppShell): keeps the rest timer in the
 * notification bar and the in-app bar in step, both ways. Shown only while
 * "Rest over" is on in Settings and Android allows notifications; the in-app
 * bar works regardless.
 */
export function NativeRestTimerSync() {
  const timer = useRestTimer();
  const prefs = useNotificationPrefs();
  const permission = useNotificationPermission();
  const ready = prefs.isSuccess && permission.isSuccess;
  const enabled = ready && prefs.data.restOver && permission.data === 'granted';

  // In-app start / -/+ / stop -> the notification bar and the exact alarm.
  useEffect(() => {
    if (!ready) return;
    const request = enabled && timer !== null ? nativeRestRequest(timer, Date.now()) : null;
    if (request !== null) {
      platform.restTimer.show(request).catch(() => {
        // Not shown (e.g. permission withdrawn meanwhile): the in-app bar still runs.
      });
    } else if (timer === null || !enabled) {
      // A finished timer that lingers in the app leaves the "Rest over" alert alone.
      platform.restTimer.clear().catch(() => {
        // Nothing to clear.
      });
    }
  }, [ready, enabled, timer]);

  // The notification bar -> the app: live, and on every return to the front.
  useEffect(() => {
    reconcileNow();
    const unlisten = platform.restTimer.onChange(applyNative);
    const onVisible = () => {
      if (document.visibilityState === 'visible') reconcileNow();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      unlisten();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  return null;
}
