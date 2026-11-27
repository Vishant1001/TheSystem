import { describe, expect, it } from 'vitest';
import { isTextEntry } from './useTyping';

describe('typing (the keyboard is up)', () => {
  it('text inputs and text areas open the keyboard', () => {
    for (const type of ['text', 'number', 'email', 'password', 'time', 'search']) {
      expect(isTextEntry({ tagName: 'INPUT', type })).toBe(true);
    }
    expect(isTextEntry({ tagName: 'input' })).toBe(true);
    expect(isTextEntry({ tagName: 'TEXTAREA' })).toBe(true);
  });

  it('buttons, checkboxes, selects and nothing focused do not', () => {
    for (const type of ['button', 'submit', 'checkbox', 'radio']) {
      expect(isTextEntry({ tagName: 'INPUT', type })).toBe(false);
    }
    expect(isTextEntry({ tagName: 'BUTTON' })).toBe(false);
    expect(isTextEntry({ tagName: 'SELECT' })).toBe(false);
    expect(isTextEntry(null)).toBe(false);
  });
});
