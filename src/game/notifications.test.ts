import { describe, expect, it } from 'vitest';
import { GAME_CONFIG, PENALTY_MODES } from './config';
import type { DayKind } from './countdown';
import { wallTimeToInstant } from './dates';
import {
  morningTimeAllowed,
  parseMorningTime,
  plannedNotifications,
  type NotificationPrefs,
  type PlannerInput,
} from './notifications';
import data from './testdata/notification-vectors.json';

interface RawVector {
  note: string;
  now: string;
  prefs?: NotificationPrefs;
  input: {
    timeZone: string;
    rulesFrom: string;
    days: {
      gameDate: string;
      mode: string;
      dayKind: string;
      coreTotal: number;
      coreRemaining: number;
    }[];
    trial: { deadline: string; title: string } | null;
  };
  expected: {
    type: string;
    fireAt: string;
    gameDate: string;
    route: string;
    hoursLeft: number | null;
    trialTitle: string | null;
  }[];
}

const MODES: readonly string[] = PENALTY_MODES;
const DAY_KINDS: readonly string[] = ['normal', 'rest', 'safe'];

function toInput(raw: RawVector['input']): PlannerInput {
  return {
    timeZone: raw.timeZone,
    rulesFrom: raw.rulesFrom,
    days: raw.days.map((day) => {
      if (!MODES.includes(day.mode) || !DAY_KINDS.includes(day.dayKind)) {
        throw new Error(`bad vector day ${JSON.stringify(day)}`);
      }
      return {
        ...day,
        mode: day.mode as (typeof PENALTY_MODES)[number],
        dayKind: day.dayKind as DayKind,
      };
    }),
    trial:
      raw.trial === null
        ? null
        : { deadline: new Date(raw.trial.deadline), title: raw.trial.title },
  };
}

const vectors = data.vectors as RawVector[];
const defaultPrefs: NotificationPrefs = data.defaultPrefs;

describe('plannedNotifications parity vectors (ADR-8)', () => {
  it.each(vectors)('$note', (vector) => {
    const planned = plannedNotifications(
      toInput(vector.input),
      vector.prefs ?? defaultPrefs,
      new Date(vector.now),
    );
    expect(planned.map((item) => ({ ...item, fireAt: item.fireAt.toISOString() }))).toEqual(
      vector.expected.map((item) => ({ ...item, fireAt: new Date(item.fireAt).toISOString() })),
    );
  });

  it('covers every case the brief asks for', () => {
    const notes = vectors.map((vector) => vector.note).join('\n');
    for (const needle of [
      'spring-forward',
      'fall-back',
      'rollover',
      'rest day',
      'safe',
      'mode change effective tomorrow',
      'trial deadline after the rollover',
      'everything done',
    ]) {
      expect(notes).toContain(needle);
    }
  });
});

describe('the planning window', () => {
  const vector = vectors[0];
  if (vector === undefined) throw new Error('no vectors');
  const input = toInput(vector.input);

  it('never plans the past, and stops at the configured horizon', () => {
    const warning = new Date('2026-11-24T22:00:00Z');
    // At the very instant it fires, it is no longer "planned".
    expect(
      plannedNotifications(input, defaultPrefs, warning).some(
        (n) => n.type === 'penalty_warning' && n.gameDate === '2026-11-24',
      ),
    ).toBe(false);
    // Exactly one window before, it is the last thing inside.
    const horizon = GAME_CONFIG.notifications.planningWindowHours * 3_600_000;
    const atEdge = new Date(warning.getTime() - horizon);
    expect(
      plannedNotifications(input, defaultPrefs, atEdge).some(
        (n) => n.type === 'penalty_warning' && n.gameDate === '2026-11-24',
      ),
    ).toBe(true);
    const beyond = new Date(warning.getTime() - horizon - 1);
    expect(
      plannedNotifications(input, defaultPrefs, beyond).some(
        (n) => n.type === 'penalty_warning' && n.gameDate === '2026-11-24',
      ),
    ).toBe(false);
  });

  it('returns items in fire order, all inside the window', () => {
    for (const raw of vectors) {
      const now = new Date(raw.now);
      const planned = plannedNotifications(toInput(raw.input), raw.prefs ?? defaultPrefs, now);
      const times = planned.map((item) => item.fireAt.getTime());
      expect(times).toEqual([...times].sort((a, b) => a - b));
      for (const time of times) {
        expect(time).toBeGreaterThan(now.getTime());
        expect(time).toBeLessThanOrEqual(
          now.getTime() + GAME_CONFIG.notifications.planningWindowHours * 3_600_000,
        );
      }
    }
  });
});

describe('morning time (b10)', () => {
  it('parses HH:MM only', () => {
    expect(parseMorningTime('08:00')).toEqual({ hour: 8, minute: 0 });
    expect(parseMorningTime('07:30')).toEqual({ hour: 7, minute: 30 });
    for (const bad of ['8:00', '24:00', '07:60', '0800', '', '07:30:00']) {
      expect(parseMorningTime(bad), bad).toBeNull();
    }
  });

  it.each(data.morningTimes)('shared parity case $time -> $allowed', ({ time, allowed }) => {
    expect(morningTimeAllowed(time)).toBe(allowed);
  });

  it('allows the rollover hour up to, not including, the earliest warning hour', () => {
    expect(morningTimeAllowed('03:00')).toBe(true);
    expect(morningTimeAllowed('02:59')).toBe(false);
    expect(morningTimeAllowed('20:59')).toBe(true);
    expect(morningTimeAllowed('21:00')).toBe(false);
    expect(morningTimeAllowed(GAME_CONFIG.notifications.defaultMorningTime)).toBe(true);
  });
});

describe('notification config', () => {
  it('switches every type on by default', () => {
    expect(Object.values(GAME_CONFIG.notifications.defaults).every(Boolean)).toBe(true);
  });
});

describe('wallTimeToInstant with minutes', () => {
  it('places minutes inside the hour, and pushes a skipped time past the gap like Postgres', () => {
    expect(wallTimeToInstant('2026-11-25', 7, 'Europe/Berlin', 30).toISOString()).toBe(
      '2026-11-25T06:30:00.000Z',
    );
    // 02:30 does not exist on 2026-03-29 in Berlin: it means 03:30 CEST.
    expect(wallTimeToInstant('2026-03-29', 2, 'Europe/Berlin', 30).toISOString()).toBe(
      '2026-03-29T01:30:00.000Z',
    );
    expect(() => wallTimeToInstant('2026-11-25', 7, 'Europe/Berlin', 60)).toThrow(RangeError);
  });
});
