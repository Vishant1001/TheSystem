import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { syncHere } from '../../features/notifications/thisDevice';
import { GAME_CONFIG } from '../../game';
import { platform } from '../../platform';
import { supabase } from '../supabase';

/** Every notifications query lives under this key. */
export const notificationsKey = ['notifications'] as const;
export const notificationPrefsKey = [...notificationsKey, 'prefs'] as const;
export const pushDevicesKey = [...notificationsKey, 'devices'] as const;
export const notificationPermissionKey = [...notificationsKey, 'permission'] as const;
export const reliabilityKey = [...notificationsKey, 'reliability'] as const;
export const thisDeviceKey = (userId: string) =>
  [...notificationsKey, 'this-device', userId] as const;

/** The shape notification_prefs_json returns, and what set_notification_prefs takes. */
export const notificationPrefsSchema = z.object({
  penaltyWarning: z.boolean(),
  finalHour: z.boolean(),
  trialDeadline: z.boolean(),
  dailyQuest: z.boolean(),
  restOver: z.boolean(),
  morningTime: z.string(),
});
export type NotificationPrefs = z.infer<typeof notificationPrefsSchema>;

const prefsRowSchema = z.object({
  penalty_warning: z.boolean(),
  final_hour: z.boolean(),
  trial_deadline: z.boolean(),
  daily_quest: z.boolean(),
  rest_over: z.boolean(),
  morning_time: z.string(),
});

/** Every hunter gets a row from a trigger (N2); the config defaults cover a gap. */
export async function fetchNotificationPrefs(): Promise<NotificationPrefs> {
  const { data, error } = await supabase
    .from('notification_prefs')
    .select('penalty_warning, final_hour, trial_deadline, daily_quest, rest_over, morning_time')
    .maybeSingle();
  if (error) throw error;
  const { defaults, defaultMorningTime } = GAME_CONFIG.notifications;
  if (data === null) return { ...defaults, morningTime: defaultMorningTime };
  const row = prefsRowSchema.parse(data);
  return {
    penaltyWarning: row.penalty_warning,
    finalHour: row.final_hour,
    trialDeadline: row.trial_deadline,
    dailyQuest: row.daily_quest,
    restOver: row.rest_over,
    // A time column reads back as HH:MM:SS.
    morningTime: row.morning_time.slice(0, 5),
  };
}

export function useNotificationPrefs() {
  return useQuery({ queryKey: notificationPrefsKey, queryFn: fetchNotificationPrefs });
}

const pushDeviceSchema = z.object({
  id: z.string(),
  endpoint: z.string(),
  device_label: z.string().nullable(),
  created_at: z.string(),
  last_success_at: z.string().nullable(),
  failure_count: z.number().int(),
});
export type PushDevice = z.infer<typeof pushDeviceSchema>;

export async function fetchPushDevices(): Promise<PushDevice[]> {
  const { data, error } = await supabase
    .from('push_subscriptions')
    .select('id, endpoint, device_label, created_at, last_success_at, failure_count')
    .order('created_at');
  if (error) throw error;
  return z.array(pushDeviceSchema).parse(data);
}

export function usePushDevices() {
  return useQuery({ queryKey: pushDevicesKey, queryFn: fetchPushDevices });
}

/**
 * This browser's subscription, kept in sync on every app start (follows a
 * rotated endpoint, drops a leftover one). Off when not allowed here.
 */
export function useThisDevice(userId: string | null) {
  return useQuery({
    queryKey: thisDeviceKey(userId ?? ''),
    queryFn: () => syncHere(userId ?? ''),
    enabled: userId !== null,
    staleTime: Infinity,
    retry: false,
  });
}

/**
 * The system's notification permission for this app on this device. Re-read
 * whenever the app comes back to the front (it may have been changed in the
 * system settings); set directly after the in-app prompt.
 */
export function useNotificationPermission() {
  return useQuery({
    queryKey: notificationPermissionKey,
    queryFn: () => platform.notifications.permission(),
    refetchOnWindowFocus: 'always',
  });
}

/**
 * N8: what Android allows the app (exact alarms, battery). Re-read whenever
 * the app returns to the front, i.e. after a visit to Android's settings.
 */
export function useReliability() {
  return useQuery({
    queryKey: reliabilityKey,
    queryFn: () => platform.reliability.status(),
    refetchOnWindowFocus: 'always',
  });
}
