import { SystemButton } from '../../components/SystemButton';
import { SystemWindow } from '../../components/SystemWindow';
import { systemCopy } from '../../copy/system';
import type { ReliabilityStatus, ReliabilityTarget } from '../../platform';
import { reliabilityRows } from './reliabilityRows';

const copy = systemCopy.notificationSettings.reliability;

interface ReliabilityCardProps {
  status: ReliabilityStatus;
  error: string | null;
  onOpen: (target: ReliabilityTarget) => void;
}

/**
 * Settings -> Notifications -> Reliability (N8, Android app only). A setting
 * that is fine shows no button; one that is not links to the Android screen
 * that fixes it. The state is re-read when the app returns to the front.
 */
export function ReliabilityCard({ status, error, onOpen }: ReliabilityCardProps) {
  return (
    <SystemWindow title={copy.title}>
      <p className="mb-3 text-sm text-steel">{copy.intro}</p>
      <ul className="flex flex-col gap-4">
        {reliabilityRows(status).map((row) => (
          <li key={row.target} className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm text-hunter">{row.label}</span>
              <span
                className={`font-display text-xs tracking-[0.14em] uppercase ${row.ok ? 'text-system-glow' : 'text-penalty-text'}`}
              >
                {row.state}
              </span>
            </div>
            <p className="text-xs text-steel">{row.why}</p>
            {!row.ok && (
              <div className="pt-1">
                <SystemButton
                  tone="ghost"
                  onClick={() => {
                    onOpen(row.target);
                  }}
                >
                  {row.action}
                </SystemButton>
              </div>
            )}
          </li>
        ))}
      </ul>
      {error !== null && (
        <p role="alert" className="pt-2 text-center text-xs text-penalty-text">
          {error}
        </p>
      )}
    </SystemWindow>
  );
}
