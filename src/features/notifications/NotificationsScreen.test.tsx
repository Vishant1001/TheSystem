import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { systemCopy } from '../../copy/system';
import { NotificationTypes } from './NotificationTypes';
import { DeviceStatusLine } from './NotificationsScreen';
import { PushDeviceList } from './PushDeviceList';

const copy = systemCopy.notificationSettings;
const noop = () => undefined;
const prefs = {
  penaltyWarning: true,
  finalHour: false,
  trialDeadline: true,
  dailyQuest: true,
  restOver: true,
  morningTime: '08:00',
};

describe('Settings -> Notifications', () => {
  it('shows a switch per web type, with its state; rest over only in the native app', () => {
    const web = renderToStaticMarkup(
      <NotificationTypes
        prefs={prefs}
        showRestOver={false}
        pending={false}
        error={null}
        onToggle={noop}
        onMorningTime={noop}
      />,
    );
    for (const type of ['penaltyWarning', 'finalHour', 'trialDeadline', 'dailyQuest'] as const) {
      expect(web).toContain(copy.types[type]);
    }
    expect(web).not.toContain(copy.types.restOver);
    expect(web.match(/role="switch"/g)).toHaveLength(4);
    expect(web.match(/aria-checked="false"/g)).toHaveLength(1);
    expect(web).toContain('value="08:00"');

    const native = renderToStaticMarkup(
      <NotificationTypes
        prefs={prefs}
        showRestOver
        pending={false}
        error={null}
        onToggle={noop}
        onMorningTime={noop}
      />,
    );
    expect(native).toContain(copy.types.restOver);
  });

  it('flags a morning time outside the game day', () => {
    const html = renderToStaticMarkup(
      <NotificationTypes
        prefs={{ ...prefs, morningTime: '02:00' }}
        showRestOver={false}
        pending={false}
        error={null}
        onToggle={noop}
        onMorningTime={noop}
      />,
    );
    expect(html).toContain('role="alert"');
  });

  it('explains how to fix a blocked permission', () => {
    const html = renderToStaticMarkup(<DeviceStatusLine status="denied" />);
    expect(html).toContain(copy.status.denied);
    expect(html).toContain(copy.fix.denied);
    expect(renderToStaticMarkup(<DeviceStatusLine status="prompt" />)).toContain(
      copy.status.prompt,
    );
  });

  it('lists devices, marks this one, shows delivery health and Remove', () => {
    const html = renderToStaticMarkup(
      <PushDeviceList
        devices={[
          {
            id: 'd1',
            endpoint: 'https://push.test/here',
            device_label: 'Chrome · Windows',
            created_at: '2026-11-20T10:00:00Z',
            last_success_at: null,
            failure_count: 0,
          },
          {
            id: 'd2',
            endpoint: 'https://push.test/phone',
            device_label: null,
            created_at: '2026-11-21T10:00:00Z',
            last_success_at: '2026-11-22T21:00:00Z',
            failure_count: 2,
          },
        ]}
        thisEndpoint="https://push.test/here"
        removingId={null}
        error={null}
        onRemove={noop}
      />,
    );
    expect(html).toContain('Chrome · Windows');
    expect(html).toContain(copy.unnamedDevice);
    expect(html.match(new RegExp(copy.thisDeviceTag, 'g'))).toHaveLength(1);
    expect(html).toContain(copy.neverDelivered);
    expect(html).toContain(copy.failures(2));
    expect(html.match(new RegExp(`>${copy.remove}<`, 'g'))).toHaveLength(2);
  });
});
