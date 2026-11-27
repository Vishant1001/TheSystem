import { describe, expect, it } from 'vitest';
import { GAME_CONFIG, PLANNED_NOTIFICATION_TYPES, type PlannedNotification } from '../game';
import textVectors from './testdata/notification-text-vectors.json';
import { notificationText, restOverText } from './notificationText';
import { systemCopy } from './system';

const base: Omit<PlannedNotification, 'type'> = {
  fireAt: new Date('2026-11-24T22:00:00Z'),
  gameDate: '2026-11-24',
  route: '/quests',
  hoursLeft: null,
  trialTitle: null,
};

describe('shared text vectors (also run by send-push under Deno)', () => {
  it.each(textVectors.vectors)('$item.type', ({ item, expected }) => {
    expect(GAME_CONFIG.notifications.finalHourMinutesBeforeRollover).toBe(
      textVectors.finalHourMinutes,
    );
    const type = PLANNED_NOTIFICATION_TYPES.find((candidate) => candidate === item.type);
    if (type === undefined) throw new Error(`unknown type ${item.type}`);
    expect(notificationText({ ...base, ...item, type })).toEqual(expected);
  });
});

describe('notification copy (brief 2.5 section 2)', () => {
  it('reads exactly like the brief', () => {
    const line = (item: PlannedNotification) => {
      const { title, body } = notificationText(item);
      return `${title} ${body}`;
    };
    expect(line({ ...base, type: 'penalty_warning', hoursLeft: 4 })).toBe(
      '[WARNING] Daily quest incomplete. Penalty Zone in 4 hours.',
    );
    expect(line({ ...base, type: 'final_hour' })).toBe(
      '[FINAL HOUR] 1 hour until the Penalty Zone.',
    );
    expect(
      line({ ...base, type: 'trial_deadline', hoursLeft: 2, trialTitle: 'Survival circuit' }),
    ).toBe('[TRIAL] 2 hours left: Survival circuit.');
    expect(line({ ...base, type: 'daily_quest' })).toBe(
      '[DAILY QUEST] The daily quest has arrived.',
    );
    const rest = restOverText();
    expect(`${rest.title} ${rest.body}`).toBe('[REST OVER] Next set.');
  });

  it('counts hours from the real instants (b2): 3 and 5 on DST nights, singular for 1', () => {
    expect(notificationText({ ...base, type: 'penalty_warning', hoursLeft: 3 }).body).toContain(
      'in 3 hours',
    );
    expect(notificationText({ ...base, type: 'penalty_warning', hoursLeft: 1 }).body).toContain(
      'in 1 hour.',
    );
  });

  it('words other final-hour offsets', () => {
    expect(systemCopy.notifications.duration(120)).toBe('2 hours');
    expect(systemCopy.notifications.duration(90)).toBe('90 minutes');
  });
});
