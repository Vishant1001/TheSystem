import { describe, expect, it } from 'vitest';
import { systemCopy } from '../../copy/system';
import type { PlannerInput } from '../../game';
import { parsePlannerInput } from '../../lib/queries/notificationPlan';
import type { NotificationPrefs } from '../../lib/queries/notifications';
import { gameNotificationId, gameNotifications } from './gameSchedule';

const prefs: NotificationPrefs = {
  penaltyWarning: true,
  finalHour: true,
  trialDeadline: true,
  dailyQuest: true,
  restOver: true,
  morningTime: '08:00',
};

/** Berlin, 2026-11-27 (CET, UTC+1). Standard mode warns at 23:00. */
const input = (over: Partial<PlannerInput['days'][number]> = {}): PlannerInput => ({
  timeZone: 'Europe/Berlin',
  rulesFrom: '2026-11-01',
  days: [
    {
      gameDate: '2026-11-27',
      mode: 'standard',
      dayKind: 'normal',
      coreTotal: 3,
      coreRemaining: 2,
      ...over,
    },
  ],
  trial: null,
});
const afternoon = new Date('2026-11-27T14:00:00Z'); // 15:00 in Berlin

const types = (items: ReturnType<typeof gameNotifications>) =>
  items.map((item) => [item.id, item.title, item.at.toISOString()]);

describe('N7: what the Android app schedules', () => {
  it('an open core quest: the warning at 23:00 and the final hour at 02:00, in System voice', () => {
    expect(types(gameNotifications(input(), prefs, afternoon))).toEqual([
      [202611270, systemCopy.notifications.penaltyWarning.title, '2026-11-27T22:00:00.000Z'],
      [202611271, systemCopy.notifications.finalHour.title, '2026-11-28T01:00:00.000Z'],
    ]);
    const [warning] = gameNotifications(input(), prefs, afternoon);
    expect(warning?.body).toBe(systemCopy.notifications.penaltyWarning.body(4));
    expect(warning?.route).toBe('/quests');
    expect(warning?.channelName).toBe(systemCopy.notificationSettings.channels.game);
  });

  it('the last core quest done: tonight’s warning and final hour are no longer planned', () => {
    expect(gameNotifications(input({ coreRemaining: 0 }), prefs, afternoon)).toEqual([]);
  });

  it('Sick mode (a safe day) plans nothing; a rest day plans no warning', () => {
    expect(gameNotifications(input({ dayKind: 'safe' }), prefs, afternoon)).toEqual([]);
    expect(gameNotifications(input({ dayKind: 'rest' }), prefs, afternoon)).toEqual([]);
  });

  it('a new trial schedules its warning 2 hours before the deadline', () => {
    const withTrial: PlannerInput = {
      ...input({ coreRemaining: 0 }),
      trial: { deadline: new Date('2026-11-27T20:00:00Z'), title: 'Survival circuit' },
    };
    const [trial] = gameNotifications(withTrial, prefs, afternoon);
    expect(trial?.id).toBe(202611272);
    expect(trial?.at.toISOString()).toBe('2026-11-27T18:00:00.000Z');
    expect(trial?.body).toBe(systemCopy.notifications.trialDeadline.body(2, 'Survival circuit'));
  });

  it('switched-off types are not scheduled', () => {
    expect(
      gameNotifications(input(), { ...prefs, penaltyWarning: false }, afternoon).map((i) => i.id),
    ).toEqual([202611271]);
  });

  it('ids are one per type and game day, the same on every re-plan', () => {
    const first = gameNotifications(input(), prefs, afternoon);
    const later = gameNotifications(input(), prefs, new Date('2026-11-27T20:00:00Z'));
    expect(later.map((i) => i.id)).toEqual(first.map((i) => i.id));
    const ids = new Set(
      ['penalty_warning', 'final_hour', 'trial_deadline', 'daily_quest'].map((type) =>
        gameNotificationId({
          type: type as 'penalty_warning',
          fireAt: afternoon,
          gameDate: '2026-11-27',
          route: '/quests',
          hoursLeft: null,
          trialTitle: null,
        }),
      ),
    );
    expect(ids.size).toBe(4);
    expect(Math.max(...ids)).toBeLessThan(2 ** 31);
  });

  it('reads the server’s planner input (dates as text, trial optional)', () => {
    const parsed = parsePlannerInput({
      timeZone: 'Europe/Berlin',
      rulesFrom: '2026-11-01',
      days: [input().days[0]],
      trial: { deadline: '2026-11-27T20:00:00+00:00', title: 'Survival circuit' },
    });
    expect(parsed.trial?.deadline.toISOString()).toBe('2026-11-27T20:00:00.000Z');
    expect(parsePlannerInput({ ...parsed, trial: null }).trial).toBeNull();
    expect(() => parsePlannerInput({ timeZone: 'X' })).toThrow();
  });
});
