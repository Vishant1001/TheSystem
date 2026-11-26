import { GAME_CONFIG, type GameConfig, type PlannedNotification } from '../game';
import { systemCopy } from './system';

const copy = systemCopy.notifications;

/**
 * The words for a planned notification (ADR-8: the planner returns facts,
 * the copy file owns the wording). Used by both schedulers; the server gets
 * the same strings in N3.
 */
export function notificationText(
  item: PlannedNotification,
  config: GameConfig = GAME_CONFIG,
): { title: string; body: string } {
  switch (item.type) {
    case 'penalty_warning':
      return {
        title: copy.penaltyWarning.title,
        body: copy.penaltyWarning.body(item.hoursLeft ?? 0),
      };
    case 'final_hour':
      return {
        title: copy.finalHour.title,
        body: copy.finalHour.body(
          copy.duration(config.notifications.finalHourMinutesBeforeRollover),
        ),
      };
    case 'trial_deadline':
      return {
        title: copy.trialDeadline.title,
        body: copy.trialDeadline.body(item.hoursLeft ?? 0, item.trialTitle ?? ''),
      };
    case 'daily_quest':
      return { title: copy.dailyQuest.title, body: copy.dailyQuest.body };
  }
}

/** The rest-over alert (native only; not planned, it follows the rest timer). */
export function restOverText(): { title: string; body: string } {
  return { title: copy.restOver.title, body: copy.restOver.body };
}
