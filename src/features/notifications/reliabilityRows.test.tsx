import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { systemCopy } from '../../copy/system';
import { ReliabilityCard } from './ReliabilityCard';
import { reliabilityRows } from './reliabilityRows';

const copy = systemCopy.notificationSettings.reliability;
const noop = () => undefined;

describe('Settings -> Notifications -> Reliability (N8)', () => {
  it('all fine: both rows say so, with their one-line why and no button', () => {
    const status = { notifications: true, exactAlarms: true, batteryUnrestricted: true };
    expect(reliabilityRows(status).map((row) => [row.target, row.ok, row.state])).toEqual([
      ['exactAlarms', true, copy.exactAlarms.ok],
      ['battery', true, copy.battery.ok],
    ]);
    const html = renderToStaticMarkup(
      <ReliabilityCard status={status} error={null} onOpen={noop} />,
    );
    expect(html).toContain(copy.exactAlarms.why);
    expect(html).toContain(copy.battery.why);
    expect(html).not.toContain('<button');
  });

  it('battery optimised: says so and links to the app settings', () => {
    const status = { notifications: true, exactAlarms: true, batteryUnrestricted: false };
    const [, battery] = reliabilityRows(status);
    expect(battery).toMatchObject({ ok: false, state: copy.battery.bad, target: 'battery' });
    const html = renderToStaticMarkup(
      <ReliabilityCard status={status} error={null} onOpen={noop} />,
    );
    expect(html).toContain(copy.battery.action);
    expect(html).not.toContain(copy.exactAlarms.action);
  });

  it('exact alarms not allowed: says so and links to the alarm settings', () => {
    const status = { notifications: true, exactAlarms: false, batteryUnrestricted: true };
    const html = renderToStaticMarkup(
      <ReliabilityCard status={status} error={null} onOpen={noop} />,
    );
    expect(html).toContain(copy.exactAlarms.bad);
    expect(html).toContain(copy.exactAlarms.action);
  });
});
