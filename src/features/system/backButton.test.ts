import { describe, expect, it } from 'vitest';
import { backAction } from './backButton';

describe('Android back button (N5)', () => {
  it('goes back through the app history', () => {
    expect(backAction('/quests', true)).toBe('back');
    expect(backAction('/settings/notifications', true)).toBe('back');
  });

  it('closes the app from its first screen', () => {
    expect(backAction('/', false)).toBe('exit');
    expect(backAction('/auth', false)).toBe('exit');
  });

  it('never leaves a gate, with or without history', () => {
    for (const gate of ['/report', '/penalty']) {
      expect(backAction(gate, true)).toBe('stay');
      expect(backAction(gate, false)).toBe('stay');
    }
  });
});
