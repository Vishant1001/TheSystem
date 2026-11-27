import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { SystemButton } from '../../components/SystemButton';
import { SystemLink } from '../../components/SystemLink';
import { SystemErrorPanel, SystemLoading } from '../../components/SystemStates';
import { SystemWindow } from '../../components/SystemWindow';
import { systemCopy } from '../../copy/system';
import {
  useRemovePushDevice,
  useSetNotificationPrefs,
  useThisDeviceSwitch,
} from '../../lib/mutations/notifications';
import {
  notificationPermissionKey,
  useNotificationPermission,
  useNotificationPrefs,
  usePushDevices,
  useReliability,
  useThisDevice,
  type NotificationPrefs,
} from '../../lib/queries/notifications';
import { systemMessage } from '../../lib/systemError';
import { platform } from '../../platform';
import { useAuth } from '../auth/authContext';
import { NotificationTypes, type NotificationTypeKey } from './NotificationTypes';
import { PushDeviceList } from './PushDeviceList';
import { ReliabilityCard } from './ReliabilityCard';
import { deviceStatus, receiveStep, type DeviceStatus } from './notificationStatus';

const copy = systemCopy.notificationSettings;

/** The status line, and how to fix "Blocked" (brief 6). */
export function DeviceStatusLine({ status }: { status: DeviceStatus }) {
  const fix =
    status === 'denied'
      ? platform.kind === 'native'
        ? copy.fix.deniedApp
        : copy.fix.denied
      : status === 'unsupported' && platform.kind === 'web'
        ? copy.fix.unsupported
        : null;
  return (
    <div className="flex flex-col gap-1">
      <p
        className={`text-sm ${status === 'receiving' ? 'text-system-glow' : status === 'denied' ? 'text-penalty-text' : 'text-hunter'}`}
        role="status"
      >
        {status === 'denied' && platform.kind === 'native'
          ? copy.status.deniedApp
          : copy.status[status]}
      </p>
      {fix !== null && <p className="text-xs text-steel">{fix}</p>}
    </div>
  );
}

/**
 * Settings -> Notifications (N4). Preferences apply at once and are not
 * versioned. Permission is never asked on load: only when the hunter turns
 * something on, and only after the explanation.
 */
export function NotificationsScreen() {
  const userId = useAuth().session?.user.id ?? null;
  const prefs = useNotificationPrefs();
  const devices = usePushDevices();
  const thisDevice = useThisDevice(userId);
  const savePrefs = useSetNotificationPrefs();
  const deviceSwitch = useThisDeviceSwitch(userId ?? '');
  const thisEndpoint = thisDevice.data?.receiving === true ? thisDevice.data.endpoint : null;
  const removeDevice = useRemovePushDevice(thisEndpoint);
  const queryClient = useQueryClient();
  const permission = useNotificationPermission();
  // N8: Android only; null on the web, so the card never shows there.
  const reliability = useReliability();
  const [reliabilityError, setReliabilityError] = useState<string | null>(null);
  const [explaining, setExplaining] = useState<(() => void) | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (prefs.isPending || devices.isPending || permission.isPending) return <SystemLoading />;
  if (prefs.isError || devices.isError || permission.isError) {
    return (
      <SystemErrorPanel
        message={systemMessage(
          prefs.error ?? devices.error ?? permission.error,
          systemCopy.errors.load,
        )}
        onRetry={() => {
          void prefs.refetch();
          void devices.refetch();
          void permission.refetch();
        }}
      />
    );
  }

  const delivery = platform.notifications.delivery;
  const status = deviceStatus({
    delivery,
    availability: platform.push.availability(),
    permission: permission.data,
    receiving: thisDevice.data?.receiving === true,
  });
  const fail = (cause: unknown) => {
    setError(systemMessage(cause));
  };
  const subscribeHere = () => {
    deviceSwitch.mutate(true, { onError: fail });
  };

  /** Make sure this device can receive, then run `then` (the saved choice). */
  const receiveThen = (then: () => void) => {
    setError(null);
    const step = receiveStep(status);
    if (step === 'explainThenAsk') {
      setExplaining(() => then);
      return;
    }
    if (step === 'subscribe') subscribeHere();
    then();
  };

  const save = (next: NotificationPrefs) => {
    savePrefs.mutate(next, { onError: fail });
  };
  const toggle = (type: NotificationTypeKey, on: boolean) => {
    const next = { ...prefs.data, [type]: on };
    if (on) receiveThen(() => save(next));
    else save(next);
  };

  return (
    <>
      <SystemWindow title={copy.title}>
        <p className="mb-4 text-sm text-steel">{copy.prompt}</p>
        <p className="mb-1 font-display text-xs font-semibold tracking-[0.18em] text-steel uppercase">
          {copy.thisDevice}
        </p>
        <DeviceStatusLine status={status} />
        <div className="flex justify-center pt-3">
          {status === 'receiving' && delivery === 'web-push' ? (
            <SystemButton
              tone="ghost"
              disabled={deviceSwitch.isPending}
              onClick={() => {
                setError(null);
                deviceSwitch.mutate(false, { onError: fail });
              }}
            >
              {deviceSwitch.isPending ? copy.working : copy.disableHere}
            </SystemButton>
          ) : (
            (status === 'prompt' || status === 'allowedNotHere') && (
              <SystemButton
                disabled={deviceSwitch.isPending}
                onClick={() => {
                  receiveThen(() => undefined);
                }}
              >
                {deviceSwitch.isPending ? copy.working : copy.enableHere}
              </SystemButton>
            )
          )}
        </div>
        {thisDevice.isError && (
          <p role="alert" className="pt-2 text-center text-xs text-penalty-text">
            {systemMessage(thisDevice.error)}
          </p>
        )}
      </SystemWindow>

      <NotificationTypes
        prefs={prefs.data}
        showRestOver={platform.kind === 'native'}
        pending={savePrefs.isPending}
        error={error}
        onToggle={toggle}
        onMorningTime={(morningTime) => {
          setError(null);
          save({ ...prefs.data, morningTime });
        }}
      />

      {reliability.data !== null && reliability.data !== undefined && (
        <ReliabilityCard
          status={reliability.data}
          error={reliabilityError}
          onOpen={(target) => {
            setReliabilityError(null);
            platform.reliability.open(target).catch((cause: unknown) => {
              setReliabilityError(systemMessage(cause));
            });
          }}
        />
      )}

      {platform.kind === 'web' && (
        <PushDeviceList
          devices={devices.data}
          thisEndpoint={thisEndpoint}
          removingId={removeDevice.isPending ? (removeDevice.variables?.id ?? null) : null}
          error={removeDevice.isError ? systemMessage(removeDevice.error) : null}
          onRemove={(device) => {
            removeDevice.mutate(device);
          }}
        />
      )}

      <SystemLink to="/settings" className="w-full">
        {copy.back}
      </SystemLink>

      <ConfirmDialog
        open={explaining !== null}
        title={copy.explainTitle}
        body={delivery === 'local' ? copy.explainBodyApp : copy.explainBody}
        detail={delivery === 'local' ? copy.explainDetailApp : copy.explainDetail}
        confirmLabel={copy.explainConfirm}
        cancelLabel={copy.explainCancel}
        onCancel={() => {
          setExplaining(null);
        }}
        onConfirm={() => {
          const then = explaining;
          setExplaining(null);
          void platform.notifications.requestPermission().then((result) => {
            queryClient.setQueryData(notificationPermissionKey, result);
            // A browser also needs its push subscription; the app needs nothing more.
            if (result === 'granted' && delivery === 'web-push') subscribeHere();
            then?.();
          });
        }}
      />
    </>
  );
}
