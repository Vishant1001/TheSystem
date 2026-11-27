import { useEffect } from 'react';
import { useNotificationPlanInput } from '../../lib/queries/notificationPlan';
import { useNotificationPermission, useNotificationPrefs } from '../../lib/queries/notifications';
import { useNow } from '../../lib/useNow';
import { platform } from '../../platform';
import { gameNotifications } from './gameSchedule';

/** Plan again at least this often while the app is open (the window moves on). */
const REPLAN_INTERVAL_MS = 60 * 60 * 1000;

/**
 * N7, native app only (mounted by AppShell): keeps the device's scheduled
 * game notifications equal to the planner's list. Any change that refreshes
 * the planner input (a quest completed, food logged, Sick mode, a new trial),
 * the preferences or the permission re-plans: what no longer applies is
 * cancelled, what is new is scheduled. Without permission nothing is
 * scheduled (and schedule() is never called, so it never prompts).
 *
 * Known trade-offs (step 0, N7 review): the plan covers the native horizon
 * (72 h) from the last time the app ran; a phone that never opens the app gets
 * nothing after that. And the plan is as fresh as that last run: quests
 * completed on another device do not cancel this phone's alarms until the app
 * here opens again.
 */
export function NativeGameNotificationsSync() {
  const plan = useNotificationPlanInput();
  const prefs = useNotificationPrefs();
  const permission = useNotificationPermission();
  const tick = useNow(REPLAN_INTERVAL_MS).getTime();

  useEffect(() => {
    if (!plan.isSuccess || !prefs.isSuccess || !permission.isSuccess) return;
    const items =
      // Always from the real now: anything already past is left out, never fired late.
      permission.data === 'granted' ? gameNotifications(plan.data, prefs.data, new Date()) : [];
    platform.notifications.scheduleGame(items).catch(() => {
      // Not scheduled this time; the next refresh plans again.
    });
  }, [
    plan.isSuccess,
    plan.data,
    prefs.isSuccess,
    prefs.data,
    permission.isSuccess,
    permission.data,
    tick,
  ]);

  return null;
}
