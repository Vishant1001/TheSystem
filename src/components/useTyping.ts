import { useSyncExternalStore } from 'react';

/**
 * Whether a text field has focus (the on-screen keyboard is up). In the
 * Android app the WebView shrinks to the space above the keyboard, so the
 * fixed bottom bars would ride up over the form being typed into (found on
 * the emulator in N7). The shell hides them while typing; in browsers the
 * keyboard covers them anyway, so hiding changes nothing there.
 */

/** Inputs that open a keyboard; buttons, checkboxes and the like do not. */
const NON_TEXT_INPUTS = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'hidden',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

export function isTextEntry(element: { tagName: string; type?: string } | null): boolean {
  if (element === null) return false;
  const tag = element.tagName.toUpperCase();
  if (tag === 'TEXTAREA') return true;
  if (tag !== 'INPUT') return false;
  return !NON_TEXT_INPUTS.has((element.type ?? 'text').toLowerCase());
}

function subscribe(onChange: () => void): () => void {
  document.addEventListener('focusin', onChange);
  document.addEventListener('focusout', onChange);
  return () => {
    document.removeEventListener('focusin', onChange);
    document.removeEventListener('focusout', onChange);
  };
}

function snapshot(): boolean {
  const active = document.activeElement;
  if (active === null) return false;
  return isTextEntry({ tagName: active.tagName, type: active.getAttribute('type') ?? undefined });
}

export function useTyping(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}
