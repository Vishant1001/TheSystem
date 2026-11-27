import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: string[] = [];

vi.mock('../features/notifications/thisDevice', () => ({
  releaseHereOnSignOut: () => {
    calls.push('release push subscription');
    return Promise.resolve();
  },
}));
vi.mock('./supabase', () => ({
  supabase: {
    auth: {
      signOut: () => {
        calls.push('end session');
        return Promise.resolve({ error: null });
      },
    },
  },
}));

const { signOut } = await import('./auth');

describe('sign-out (N2 approval)', () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it("releases this browser's push subscription before the session ends", async () => {
    await signOut();
    expect(calls).toEqual(['release push subscription', 'end session']);
  });
});
