// Notification wording for send-push. The words come from the generated copy
// of src/copy/notification-copy.json; this fills them in exactly like
// src/copy/system.ts does, and both run notification-text-vectors.json.
import copy from './notification-copy.json' with { type: 'json' };

export const NOTIFICATION_TYPES = [
  'penalty_warning',
  'final_hour',
  'trial_deadline',
  'daily_quest',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface NotificationFacts {
  type: NotificationType;
  hoursLeft: number | null;
  trialTitle: string | null;
}

function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) => values[name] ?? match);
}

/** 60 -> "1 hour", 120 -> "2 hours", 90 -> "90 minutes". */
export function duration(minutes: number): string {
  if (minutes % 60 !== 0) return `${String(minutes)} ${copy.units.minutes}`;
  const hours = minutes / 60;
  return `${String(hours)} ${hours === 1 ? copy.units.hour : copy.units.hours}`;
}

export function notificationText(
  item: NotificationFacts,
  finalHourMinutes: number,
): { title: string; body: string } {
  switch (item.type) {
    case 'penalty_warning':
      return {
        title: copy.penaltyWarning.title,
        body: fill(copy.penaltyWarning.body, { duration: duration((item.hoursLeft ?? 0) * 60) }),
      };
    case 'final_hour':
      return {
        title: copy.finalHour.title,
        body: fill(copy.finalHour.body, { duration: duration(finalHourMinutes) }),
      };
    case 'trial_deadline':
      return {
        title: copy.trialDeadline.title,
        body: fill(copy.trialDeadline.body, {
          duration: duration((item.hoursLeft ?? 0) * 60),
          trial: item.trialTitle ?? '',
        }),
      };
    case 'daily_quest':
      return { title: copy.dailyQuest.title, body: copy.dailyQuest.body };
  }
}
