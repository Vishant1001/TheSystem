import { describe, expect, it } from 'vitest';
import { systemCopy } from '../../copy/system';
import { GAME_CONFIG, plannedNotifications, type PlannerInput } from '../../game';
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

/**
 * N7 review: the app plans 72 h ahead (notifications.nativeHorizonHours), from
 * the server's facts for today and the next 3 game days.
 */
describe('N7 review: the 72 h native horizon', () => {
  type Day = PlannerInput['days'][number];
  const day = (gameDate: string, over: Partial<Day> = {}): Day => ({
    gameDate,
    mode: 'standard',
    dayKind: 'normal',
    coreTotal: 3,
    coreRemaining: 3,
    ...over,
  });
  const fourDays = (over: Record<string, Partial<Day>> = {}): PlannerInput => ({
    timeZone: 'Europe/Berlin',
    rulesFrom: '2026-11-01',
    days: ['2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30'].map((date) =>
      day(date, over[date]),
    ),
    trial: null,
  });
  const tenOClock = new Date('2026-11-27T09:00:00Z'); // 10:00 in Berlin
  const plan = (planned: PlannerInput, at = tenOClock) =>
    gameNotifications(planned, prefs, at).map((item) => `${item.title} ${item.at.toISOString()}`);
  const { penaltyWarning, finalHour, dailyQuest } = systemCopy.notifications;

  it('the config says 72 hours', () => {
    expect(GAME_CONFIG.notifications.nativeHorizonHours).toBe(72);
  });

  it('a plan made at 10:00 holds the next three mornings and each day’s warning and final hour', () => {
    expect(plan(fourDays())).toEqual([
      `${penaltyWarning.title} 2026-11-27T22:00:00.000Z`, // today 23:00
      `${finalHour.title} 2026-11-28T01:00:00.000Z`, // tonight 02:00
      `${dailyQuest.title} 2026-11-28T07:00:00.000Z`, // morning 1
      `${penaltyWarning.title} 2026-11-28T22:00:00.000Z`,
      `${finalHour.title} 2026-11-29T01:00:00.000Z`,
      `${dailyQuest.title} 2026-11-29T07:00:00.000Z`, // morning 2
      `${penaltyWarning.title} 2026-11-29T22:00:00.000Z`,
      `${finalHour.title} 2026-11-30T01:00:00.000Z`,
      `${dailyQuest.title} 2026-11-30T07:00:00.000Z`, // morning 3
      // 2026-11-30 23:00 is past the 72 h horizon (10:00 on the 30th).
    ]);
  });

  it('a known safe day 2 days ahead is skipped: no morning, warning or final hour for it', () => {
    const planned = plan(fourDays({ '2026-11-29': { dayKind: 'safe' } }));
    expect(planned).toEqual([
      `${penaltyWarning.title} 2026-11-27T22:00:00.000Z`,
      `${finalHour.title} 2026-11-28T01:00:00.000Z`,
      `${dailyQuest.title} 2026-11-28T07:00:00.000Z`,
      `${penaltyWarning.title} 2026-11-28T22:00:00.000Z`,
      `${finalHour.title} 2026-11-29T01:00:00.000Z`,
      // nothing for the safe 29th
      `${dailyQuest.title} 2026-11-30T07:00:00.000Z`,
    ]);
  });

  it('a re-plan after today’s quests are done drops tonight’s alarms and keeps the future days’', () => {
    const before = gameNotifications(fourDays(), prefs, tenOClock).map((item) => item.id);
    const afterDone = gameNotifications(
      fourDays({ '2026-11-27': { coreRemaining: 0 } }),
      prefs,
      new Date('2026-11-27T15:00:00Z'),
    ).map((item) => item.id);
    // Today's warning (…270) and final hour (…271) are gone; nothing else changed.
    expect(before.filter((id) => !afterDone.includes(id))).toEqual([202611270, 202611271]);
    expect(afterDone).toEqual([
      202611283, // morning of the 28th
      202611280,
      202611281,
      202611293,
      202611290,
      202611291,
      202611303,
    ]);
    // The same ids as before, so the device replaces them in place.
    expect(afterDone.every((id) => before.includes(id))).toBe(true);
  });

  it('the Web Push planner keeps its own 24 h window', () => {
    const webPush = plannedNotifications(fourDays(), prefs, tenOClock);
    expect(
      webPush.every((item) => item.fireAt.getTime() <= tenOClock.getTime() + 24 * 3_600_000),
    ).toBe(true);
    expect(webPush).toHaveLength(3);
  });
});
