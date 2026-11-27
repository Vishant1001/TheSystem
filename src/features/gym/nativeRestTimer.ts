import { systemCopy } from '../../copy/system';
import { GAME_CONFIG, type GameConfig } from '../../game';
import type { NativeRestTimerRequest, NativeRestTimerState } from '../../platform';
import type { RestTimer } from './restTimerStore';

/**
 * N6: the in-app rest timer <-> the native one in the notification bar, as
 * pure functions (nativeRestTimer.test.ts). NativeRestTimerSync wires them.
 */

/**
 * What to post for this in-app timer, or null when there is nothing to count
 * down (already over). The words come from the app's copy; the step and the
 * maximum from the config, so the shade's "+15 s" obeys the same limits as
 * the in-app button.
 */
export function nativeRestRequest(
  timer: RestTimer,
  nowMs: number,
  config: GameConfig = GAME_CONFIG,
): NativeRestTimerRequest | null {
  const endsAt = timer.startedAt + timer.durationS * 1000;
  if (endsAt <= nowMs) return null;
  const { stepSeconds, maxSeconds } = config.gym.restTimer;
  const gym = systemCopy.gym;
  const notifications = systemCopy.notifications;
  const channels = systemCopy.notificationSettings.channels;
  return {
    id: timer.startedAt,
    endsAt,
    maxEndsAt: timer.startedAt + maxSeconds * 1000,
    stepSeconds,
    texts: {
      title: gym.restNotificationTitle(timer.exercise),
      plusLabel: gym.restPlus,
      skipLabel: gym.restSkip,
      overTitle: notifications.restOver.title,
      overBody: notifications.restOver.body,
      ongoingChannel: channels.restTimer,
      overChannel: channels.restOver,
    },
  };
}

export type RestReconcile =
  | { kind: 'keep' }
  | { kind: 'stop'; startedAt: number }
  | { kind: 'duration'; startedAt: number; durationS: number };

/**
 * After the shade or the alarm changed the native timer: Skip stops the
 * in-app timer, +15 s lengthens it. A native record of another (older) rest
 * changes nothing.
 */
export function reconcileRestTimer(
  timer: RestTimer | null,
  native: NativeRestTimerState | null,
): RestReconcile {
  if (timer === null || native === null || native.id !== timer.startedAt) return { kind: 'keep' };
  if (native.status === 'skipped') return { kind: 'stop', startedAt: timer.startedAt };
  const durationS = Math.round((native.endsAt - timer.startedAt) / 1000);
  if (durationS === timer.durationS) return { kind: 'keep' };
  return { kind: 'duration', startedAt: timer.startedAt, durationS };
}
