import { GAME_CONFIG, PENALTY_MODES, type GameConfig } from '../../game';
import type { PermissionStatus, PushAvailability } from '../../platform';

/** The status line of Settings -> Notifications (brief 6). */
export type DeviceStatus =
  'receiving' | 'allowedNotHere' | 'prompt' | 'denied' | 'unsupported' | 'notConfigured';

export function deviceStatus(
  availability: PushAvailability,
  permission: PermissionStatus,
  receiving: boolean,
): DeviceStatus {
  if (availability === 'unsupported' || permission === 'unsupported') return 'unsupported';
  if (availability === 'not-configured') return 'notConfigured';
  if (permission === 'denied') return 'denied';
  if (permission === 'prompt') return 'prompt';
  return receiving ? 'receiving' : 'allowedNotHere';
}

/**
 * What switching a notification type on (or pressing "Receive on this
 * device") must do first on this device: explain, then show the system
 * prompt; just subscribe; or nothing (blocked or unavailable: the status line
 * says how to fix it, and the preference is still saved).
 */
export type ReceiveStep = 'explainThenAsk' | 'subscribe' | 'none';

export function receiveStep(status: DeviceStatus): ReceiveStep {
  if (status === 'prompt') return 'explainThenAsk';
  if (status === 'allowedNotHere') return 'subscribe';
  return 'none';
}

const hhmm = (hour: number, minute: number) =>
  `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

/** The allowed morning times as the hunter reads them: "03:00" to "20:59" (b10). */
export function morningBounds(config: GameConfig = GAME_CONFIG): { from: string; until: string } {
  const earliestWarning = Math.min(
    ...PENALTY_MODES.map((mode) => config.penalty.warningStartHour[mode]),
  );
  return { from: hhmm(config.dayRollover.startHour, 0), until: hhmm(earliestWarning - 1, 59) };
}
