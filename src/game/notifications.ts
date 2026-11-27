import { GAME_CONFIG, PENALTY_MODES, type GameConfig, type PenaltyMode } from './config';
import type { DayKind } from './countdown';
import { addDays, wallTimeToInstant } from './dates';
import { gameDateAt } from './gameDate';

/**
 * ADR-8: one planner, two schedulers. Given what a hunter's next game days
 * look like, the planner lists the game notifications due in the next
 * `windowHours` (default `planningWindowHours`). The native app schedules
 * exactly this list as local notifications, over its longer
 * `nativeHorizonHours`; the server's SQL twin (N2) uses it to dispatch Web Push.
 * Parity vectors run the same cases through both.
 *
 * It returns facts, not copy: the type, when, which game day it belongs to,
 * where a tap leads, and the numbers the text needs. Wording lives in
 * src/copy/system.ts. ADR-2: `now` is always passed in.
 *
 * The rest-over alert is not planned here: it follows the live rest timer and
 * exists only in the native app.
 */

export const PLANNED_NOTIFICATION_TYPES = [
  'penalty_warning',
  'final_hour',
  'trial_deadline',
  'daily_quest',
] as const;
export type PlannedNotificationType = (typeof PLANNED_NOTIFICATION_TYPES)[number];

/** Where tapping the notification opens the app (step 0, question 6). */
export type NotificationRoute = '/quests' | '/log/workout';

export interface PlannerDay {
  gameDate: string;
  /** The penalty mode in effect that day (versioned rules: tomorrow's may differ). */
  mode: PenaltyMode;
  dayKind: DayKind;
  /** Core quests that count that day, by the close_days tally rule (b9). */
  coreTotal: number;
  /** Of those, still incomplete. For a day that has not started, = coreTotal. */
  coreRemaining: number;
}

export interface PlannerInput {
  timeZone: string;
  /** First game day judged by Phase 2 rules: no penalty, so no warning, before it. */
  rulesFrom: string;
  /** The days the window can touch, normally today and tomorrow. */
  days: readonly PlannerDay[];
  /** The active Survival Trial, if any. */
  trial: { deadline: Date; title: string } | null;
}

export interface NotificationPrefs {
  penaltyWarning: boolean;
  finalHour: boolean;
  trialDeadline: boolean;
  dailyQuest: boolean;
  /** HH:MM, local wall time, inside the game day (b10). */
  morningTime: string;
}

export interface PlannedNotification {
  type: PlannedNotificationType;
  fireAt: Date;
  /** The game day it belongs to: the server fires each type once per game day. */
  gameDate: string;
  route: NotificationRoute;
  /** Whole hours to the Penalty Zone (warning) or to the trial deadline (trial). */
  hoursLeft: number | null;
  trialTitle: string | null;
}

const TYPE_ORDER: Record<PlannedNotificationType, number> = {
  penalty_warning: 0,
  final_hour: 1,
  trial_deadline: 2,
  daily_quest: 3,
};

/** "HH:MM" -> hour and minute, or null when it is not a valid time of day. */
export function parseMorningTime(text: string): { hour: number; minute: number } | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(text);
  if (match === null) return null;
  return { hour: Number(match[1]), minute: Number(match[2]) };
}

/**
 * b10: a morning time must fall inside the game day and before any warning
 * window - from the rollover up to (not including) the earliest warning hour.
 */
export function morningTimeAllowed(text: string, config: GameConfig = GAME_CONFIG): boolean {
  const time = parseMorningTime(text);
  if (time === null) return false;
  const earliestWarning = Math.min(
    ...PENALTY_MODES.map((mode) => config.penalty.warningStartHour[mode]),
  );
  return time.hour >= config.dayRollover.startHour && time.hour < earliestWarning;
}

/** The instant a game day ends: the rollover hour on the next calendar date. */
function dayEndsAt(gameDate: string, timeZone: string, config: GameConfig): Date {
  return wallTimeToInstant(addDays(gameDate, 1), config.dayRollover.startHour, timeZone);
}

const HOUR_MS = 3_600_000;

export function plannedNotifications(
  input: PlannerInput,
  prefs: NotificationPrefs,
  now: Date,
  config: GameConfig = GAME_CONFIG,
  /** How far ahead to plan; input.days must cover it. */
  windowHours: number = config.notifications.planningWindowHours,
): PlannedNotification[] {
  const settings = config.notifications;
  const windowEnd = now.getTime() + windowHours * HOUR_MS;
  const planned: PlannedNotification[] = [];
  const add = (item: PlannedNotification) => {
    const at = item.fireAt.getTime();
    if (at > now.getTime() && at <= windowEnd) planned.push(item);
  };

  for (const day of input.days) {
    const end = dayEndsAt(day.gameDate, input.timeZone, config);

    // Penalty warning and final hour: a normal day under Phase 2 rules with a
    // core quest still open (brief 2.5 section 2; rest and safe days never
    // create a penalty, so they never warn).
    const atRisk =
      day.gameDate >= input.rulesFrom && day.dayKind === 'normal' && day.coreRemaining > 0;
    if (atRisk && prefs.penaltyWarning) {
      const fireAt = wallTimeToInstant(
        day.gameDate,
        config.penalty.warningStartHour[day.mode],
        input.timeZone,
      );
      add({
        type: 'penalty_warning',
        fireAt,
        gameDate: day.gameDate,
        route: '/quests',
        // b2: from the real instants, so DST nights read 3 or 5 hours.
        hoursLeft: Math.round((end.getTime() - fireAt.getTime()) / HOUR_MS),
        trialTitle: null,
      });
    }
    if (atRisk && prefs.finalHour) {
      // b1: a fixed time before the rollover, which exists on every night.
      add({
        type: 'final_hour',
        fireAt: new Date(end.getTime() - settings.finalHourMinutesBeforeRollover * 60_000),
        gameDate: day.gameDate,
        route: '/quests',
        hoursLeft: null,
        trialTitle: null,
      });
    }

    // Daily quest arrival: the day has a core quest that counts, and is not safe.
    const morning = parseMorningTime(prefs.morningTime);
    if (prefs.dailyQuest && morning !== null && day.coreTotal > 0 && day.dayKind !== 'safe') {
      add({
        type: 'daily_quest',
        fireAt: wallTimeToInstant(day.gameDate, morning.hour, input.timeZone, morning.minute),
        gameDate: day.gameDate,
        route: '/quests',
        hoursLeft: null,
        trialTitle: null,
      });
    }
  }

  // Trial deadline: a fixed time before the deadline, on whichever game day
  // that lands (it can be after the rollover).
  if (input.trial !== null && prefs.trialDeadline) {
    const fireAt = new Date(input.trial.deadline.getTime() - settings.trialWarningMinutes * 60_000);
    add({
      type: 'trial_deadline',
      fireAt,
      gameDate: gameDateAt(fireAt, input.timeZone, config.dayRollover.startHour),
      route: '/quests',
      hoursLeft: Math.round(settings.trialWarningMinutes / 60),
      trialTitle: input.trial.title,
    });
  }

  return planned.sort(
    (a, b) => a.fireAt.getTime() - b.fireAt.getTime() || TYPE_ORDER[a.type] - TYPE_ORDER[b.type],
  );
}
