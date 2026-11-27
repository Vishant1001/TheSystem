import { useMutation, useQueryClient } from '@tanstack/react-query';
import { disableHere, enableHere } from '../../features/notifications/thisDevice';
import {
  notificationPrefsKey,
  notificationPrefsSchema,
  notificationsKey,
  type NotificationPrefs,
  type PushDevice,
} from '../queries/notifications';
import { supabase } from '../supabase';

/** Not versioned (brief 2): they are not game rules, so they apply at once. */
export function useSetNotificationPrefs() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (prefs: NotificationPrefs) => {
      const { data, error } = await supabase.rpc('set_notification_prefs', {
        p_penalty_warning: prefs.penaltyWarning,
        p_final_hour: prefs.finalHour,
        p_trial_deadline: prefs.trialDeadline,
        p_daily_quest: prefs.dailyQuest,
        p_rest_over: prefs.restOver,
        p_morning_time: prefs.morningTime,
      });
      if (error) throw error;
      return notificationPrefsSchema.parse(data);
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(notificationPrefsKey, saved);
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: notificationPrefsKey });
    },
  });
}

/** Switch this browser on or off. Permission is asked before, by the screen. */
export function useThisDeviceSwitch(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (on: boolean) => (on ? enableHere(userId) : disableHere()),
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: notificationsKey });
    },
  });
}

/** Remove a device from the list. This browser is also unsubscribed locally. */
export function useRemovePushDevice(thisEndpoint: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (device: PushDevice) => {
      if (device.endpoint === thisEndpoint) {
        await disableHere();
        return;
      }
      const { error } = await supabase.rpc('remove_push_subscription', { p_id: device.id });
      if (error) throw error;
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: notificationsKey });
    },
  });
}
