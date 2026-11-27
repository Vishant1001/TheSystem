import { isGatePath } from '../../components/gatePaths';

export type BackAction = 'stay' | 'back' | 'exit';

/**
 * The Android back button (N5): back through the app's history, close the
 * app from its first screen, and never leave a gate (Report, Penalty), which
 * only its own buttons resolve.
 */
export function backAction(pathname: string, canGoBack: boolean): BackAction {
  if (isGatePath(pathname)) return 'stay';
  return canGoBack ? 'back' : 'exit';
}
