/**
 * The gate screens (brief 3.5): the Report and the Penalty block navigation
 * until resolved. The shell hides the nav on them, and the Android back
 * button does nothing there (N5: it never exits from a gate).
 */
const GATE_PATHS = new Set(['/report', '/penalty']);

export function isGatePath(pathname: string): boolean {
  return GATE_PATHS.has(pathname);
}
