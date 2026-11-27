import { describe, expect, it } from 'vitest';
import { systemCopy } from '../../copy/system';
import { GAME_CONFIG } from '../../game';
import { notificationRoute } from '../system/notificationRoutes';
import { nativeRestRequest, reconcileRestTimer } from './nativeRestTimer';
import { parseRestTimer, type RestTimer } from './restTimerStore';

const START = 1_800_000_000_000;
const timer: RestTimer = {
  startedAt: START,
  durationS: 90,
  notified: false,
  exercise: 'Barbell Full Squat',
};
const { stepSeconds, maxSeconds } = GAME_CONFIG.gym.restTimer;

describe('rest timer -> notification bar (N6)', () => {
  it('counts down to the in-app end, titled with the exercise', () => {
    const request = nativeRestRequest(timer, START + 1000);
    expect(request).toMatchObject({
      id: START,
      endsAt: START + 90_000,
      maxEndsAt: START + maxSeconds * 1000,
      stepSeconds,
    });
    expect(request?.texts.title).toBe('Rest · Barbell Full Squat');
    expect(request?.texts.plusLabel).toBe(`+${String(stepSeconds)} s`);
    expect(request?.texts.skipLabel).toBe(systemCopy.gym.restSkip);
    expect(request?.texts.overTitle).toBe(systemCopy.notifications.restOver.title);
    expect(request?.texts.overBody).toBe(systemCopy.notifications.restOver.body);
  });

  it('is titled "Rest" without an exercise', () => {
    expect(nativeRestRequest({ ...timer, exercise: null }, START)?.texts.title).toBe('Rest');
  });

  it('posts nothing for a rest that is already over', () => {
    expect(nativeRestRequest(timer, START + 90_000)).toBeNull();
    expect(nativeRestRequest(timer, START + 120_000)).toBeNull();
  });
});

describe('notification bar -> rest timer (N6)', () => {
  it('Skip from the shade stops the in-app timer', () => {
    expect(
      reconcileRestTimer(timer, { id: START, endsAt: START + 90_000, status: 'skipped' }),
    ).toEqual({ kind: 'stop', startedAt: START });
  });

  it('+15 s from the shade lengthens it', () => {
    expect(
      reconcileRestTimer(timer, { id: START, endsAt: START + 105_000, status: 'running' }),
    ).toEqual({ kind: 'duration', startedAt: START, durationS: 105 });
  });

  it('the same end, a rest over, another rest or no record change nothing', () => {
    expect(
      reconcileRestTimer(timer, { id: START, endsAt: START + 90_000, status: 'running' }),
    ).toEqual({ kind: 'keep' });
    expect(
      reconcileRestTimer(timer, { id: START, endsAt: START + 90_000, status: 'over' }),
    ).toEqual({ kind: 'keep' });
    expect(reconcileRestTimer(timer, { id: START - 1, endsAt: START, status: 'skipped' })).toEqual({
      kind: 'keep',
    });
    expect(reconcileRestTimer(timer, null)).toEqual({ kind: 'keep' });
    expect(reconcileRestTimer(null, { id: START, endsAt: START, status: 'skipped' })).toEqual({
      kind: 'keep',
    });
  });
});

describe('stored timers', () => {
  it('reads timers stored before N6 (no exercise) and with one', () => {
    expect(parseRestTimer(JSON.stringify({ startedAt: 1, durationS: 90 }))).toEqual({
      startedAt: 1,
      durationS: 90,
      notified: false,
      exercise: null,
    });
    expect(parseRestTimer(JSON.stringify({ ...timer }))?.exercise).toBe('Barbell Full Squat');
  });
});

describe('notification taps', () => {
  it('open only the known screens', () => {
    expect(notificationRoute('/log/workout')).toBe('/log/workout');
    expect(notificationRoute('/quests')).toBe('/quests');
    expect(notificationRoute('/settings')).toBeNull();
    expect(notificationRoute('https://evil.example')).toBeNull();
    expect(notificationRoute(null)).toBeNull();
  });
});
