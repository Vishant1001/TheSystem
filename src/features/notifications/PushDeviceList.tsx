import { SystemButton } from '../../components/SystemButton';
import { SystemWindow } from '../../components/SystemWindow';
import { systemCopy } from '../../copy/system';
import type { PushDevice } from '../../lib/queries/notifications';

const copy = systemCopy.notificationSettings;

function when(iso: string): string {
  return new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

interface PushDeviceListProps {
  devices: PushDevice[];
  thisEndpoint: string | null;
  removingId: string | null;
  error: string | null;
  onRemove: (device: PushDevice) => void;
}

/** Brief 2: on the web, the list of subscribed devices with "Remove". */
export function PushDeviceList({
  devices,
  thisEndpoint,
  removingId,
  error,
  onRemove,
}: PushDeviceListProps) {
  return (
    <SystemWindow title={copy.devicesTitle} headerAside={String(devices.length)}>
      {devices.length === 0 ? (
        <p className="text-sm text-steel">{copy.noDevices}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {devices.map((device) => (
            <li key={device.id} className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 flex-col">
                <span className="truncate text-sm text-hunter">
                  {device.device_label ?? copy.unnamedDevice}
                  {device.endpoint === thisEndpoint && (
                    <span className="ml-2 text-xs text-system-glow">{copy.thisDeviceTag}</span>
                  )}
                </span>
                <span className="text-xs text-steel">
                  {device.last_success_at === null
                    ? copy.neverDelivered
                    : copy.lastDelivered(when(device.last_success_at))}
                  {device.failure_count > 0 && ` · ${copy.failures(device.failure_count)}`}
                </span>
              </div>
              <SystemButton
                tone="ghost"
                disabled={removingId !== null}
                onClick={() => {
                  onRemove(device);
                }}
              >
                {removingId === device.id ? copy.working : copy.remove}
              </SystemButton>
            </li>
          ))}
        </ul>
      )}
      {error !== null && (
        <p role="alert" className="pt-2 text-center text-xs text-penalty-text">
          {error}
        </p>
      )}
    </SystemWindow>
  );
}
