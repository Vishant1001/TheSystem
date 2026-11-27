import { useState } from 'react';
import { SystemField } from '../../components/SystemField';
import { SystemWindow } from '../../components/SystemWindow';
import { systemCopy } from '../../copy/system';
import { morningTimeAllowed } from '../../game';
import type { NotificationPrefs } from '../../lib/queries/notifications';
import { morningBounds } from './notificationStatus';

const copy = systemCopy.notificationSettings;

export type NotificationTypeKey = Exclude<keyof NotificationPrefs, 'morningTime'>;

interface NotificationTypesProps {
  prefs: NotificationPrefs;
  /** Rest over is a native-only notification (brief 2B): hidden on the web. */
  showRestOver: boolean;
  pending: boolean;
  error: string | null;
  onToggle: (type: NotificationTypeKey, on: boolean) => void;
  onMorningTime: (time: string) => void;
}

function Toggle({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => {
        onChange(!checked);
      }}
      className="flex min-h-11 w-full items-center justify-between gap-3 text-left text-sm text-hunter disabled:opacity-60"
    >
      <span>{label}</span>
      <span
        aria-hidden
        className={`relative h-6 w-11 shrink-0 border transition-colors ${
          checked ? 'border-system/70 bg-system/30' : 'border-steel/40 bg-transparent'
        }`}
      >
        <span
          className={`absolute top-0.5 h-4 w-4 transition-all ${
            checked ? 'left-6 bg-system-glow' : 'left-0.5 bg-steel/60'
          }`}
        />
      </span>
    </button>
  );
}

export function NotificationTypes({
  prefs,
  showRestOver,
  pending,
  error,
  onToggle,
  onMorningTime,
}: NotificationTypesProps) {
  const [morning, setMorning] = useState(prefs.morningTime);
  const bounds = morningBounds();
  const morningValid = morningTimeAllowed(morning);
  const types: NotificationTypeKey[] = [
    'penaltyWarning',
    'finalHour',
    'trialDeadline',
    'dailyQuest',
    ...(showRestOver ? (['restOver'] as const) : []),
  ];

  return (
    <SystemWindow title={copy.typesTitle}>
      <div className="flex flex-col gap-1">
        {types.map((type) => (
          <Toggle
            key={type}
            label={copy.types[type]}
            checked={prefs[type]}
            disabled={pending}
            onChange={(next) => {
              onToggle(type, next);
            }}
          />
        ))}
      </div>
      <div className="pt-4">
        <SystemField
          label={copy.morningLabel}
          htmlFor="morning-time"
          hint={copy.morningHint(bounds.from, bounds.until)}
          error={morningValid ? undefined : copy.morningInvalid(bounds.from, bounds.until)}
        >
          <input
            id="morning-time"
            type="time"
            value={morning}
            disabled={pending || !prefs.dailyQuest}
            onChange={(event) => {
              const next = event.target.value;
              setMorning(next);
              if (morningTimeAllowed(next) && next !== prefs.morningTime) onMorningTime(next);
            }}
            className="min-h-11 w-full border border-steel/40 bg-abyss/60 px-3 font-display text-hunter focus:border-system focus:outline-none disabled:opacity-60"
          />
        </SystemField>
      </div>
      {error !== null && (
        <p role="alert" className="pt-2 text-center text-xs text-penalty-text">
          {error}
        </p>
      )}
    </SystemWindow>
  );
}
