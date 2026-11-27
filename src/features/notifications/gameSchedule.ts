import { notificationText } from '../../copy/notificationText';
import { systemCopy } from '../../copy/system';
import {
  GAME_CONFIG,
  PLANNED_NOTIFICATION_TYPES,
  plannedNotifications,
  type PlannedNotification,
  type PlannerInput,
} from '../../game';
import type { NotificationPrefs } from '../../lib/queries/notifications';
import type { GameNotification } from '../../platform';

/**
 * N7 (ADR-8): what the Android app schedules on the device: the TS planner's
 * list for its horizon (72 h), with words from the copy file. Pure, so the
 * rules are tested without a device (gameSchedule.test.ts).
 */

/**
 * One id per type and game day (e.g. 2026-11-27 penalty warning -> 202611270),
 * so planning again replaces a notification instead of adding a second one,
 * like the server's once-per-type-per-game-day rule. Far from the rest
 * timer's id (7201).
 */
export function gameNotificationId(item: PlannedNotification): number {
  const day = Number(item.gameDate.replaceAll('-', ''));
  return day * 10 + PLANNED_NOTIFICATION_TYPES.indexOf(item.type);
}

export function gameNotifications(
  input: PlannerInput,
  prefs: NotificationPrefs,
  now: Date,
): GameNotification[] {
  // The app only plans while it runs, so it schedules its whole horizon
  // (N7 review); the Web Push dispatcher keeps the short window and plans live.
  const horizon = GAME_CONFIG.notifications.nativeHorizonHours;
  return plannedNotifications(input, prefs, now, GAME_CONFIG, horizon).map((item) => ({
    id: gameNotificationId(item),
    at: item.fireAt,
    ...notificationText(item),
    route: item.route,
    channelName: systemCopy.notificationSettings.channels.game,
  }));
}
