import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { PENALTY_MODES, type PlannerInput } from '../../game';
import { supabase } from '../supabase';
import { hunterSnapshotKey } from './hunterSnapshot';

/**
 * N7: the planner's input, from the server (notification_plan_input): the same
 * per-day facts the Web Push dispatcher plans from, including the
 * calories-in-range rule. Under the snapshot key, so every quest, food,
 * workout, safe-zone and penalty change refreshes it.
 */
export const notificationPlanKey = [...hunterSnapshotKey, 'notification-plan'] as const;

const plannerDaySchema = z.object({
  gameDate: z.string(),
  mode: z.enum(PENALTY_MODES),
  dayKind: z.enum(['normal', 'rest', 'safe']),
  coreTotal: z.number().int(),
  coreRemaining: z.number().int(),
});

const plannerInputSchema = z.object({
  timeZone: z.string(),
  rulesFrom: z.string(),
  days: z.array(plannerDaySchema),
  trial: z.object({ deadline: z.string(), title: z.string() }).nullable(),
});

export function parsePlannerInput(raw: unknown): PlannerInput {
  const input = plannerInputSchema.parse(raw);
  return {
    ...input,
    trial:
      input.trial === null
        ? null
        : { deadline: new Date(input.trial.deadline), title: input.trial.title },
  };
}

export async function fetchNotificationPlanInput(): Promise<PlannerInput> {
  const { data, error } = await supabase.rpc('notification_plan_input');
  if (error) throw error;
  return parsePlannerInput(data);
}

export function useNotificationPlanInput() {
  return useQuery({ queryKey: notificationPlanKey, queryFn: fetchNotificationPlanInput });
}
