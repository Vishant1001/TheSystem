import { systemCopy } from '../../copy/system';
import type { ReliabilityStatus, ReliabilityTarget } from '../../platform';

const copy = systemCopy.notificationSettings.reliability;

export interface ReliabilityRow {
  target: ReliabilityTarget;
  ok: boolean;
  label: string;
  state: string;
  why: string;
  action: string;
}

/**
 * Brief 6: exact alarms allowed? battery optimisation off? Each with a
 * one-line why. Pure, so the wording per state is tested.
 */
export function reliabilityRows(status: ReliabilityStatus): ReliabilityRow[] {
  return [
    {
      target: 'exactAlarms',
      ok: status.exactAlarms,
      label: copy.exactAlarms.label,
      state: status.exactAlarms ? copy.exactAlarms.ok : copy.exactAlarms.bad,
      why: copy.exactAlarms.why,
      action: copy.exactAlarms.action,
    },
    {
      target: 'battery',
      ok: status.batteryUnrestricted,
      label: copy.battery.label,
      state: status.batteryUnrestricted ? copy.battery.ok : copy.battery.bad,
      why: copy.battery.why,
      action: copy.battery.action,
    },
  ];
}
