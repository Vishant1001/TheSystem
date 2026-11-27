/**
 * The screens a notification may open (step 0, question 6): game
 * notifications -> Quests, rest -> the logger. Anything else is ignored, so
 * a notification can never send the app somewhere unexpected. The same list
 * guards public/push-handlers.js and the send-push function.
 */
const NOTIFICATION_ROUTES = new Set(['/quests', '/log/workout']);

export function notificationRoute(route: string | null): string | null {
  return route !== null && NOTIFICATION_ROUTES.has(route) ? route : null;
}
