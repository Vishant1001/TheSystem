import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import { platform } from '../../platform';
import { notificationRoute } from './notificationRoutes';

/**
 * A tapped notification opens the app on its screen (brief 2): when it
 * launched the app, and when the app was already open. A no-op on the web
 * (push-handlers.js opens routes there).
 */
export function NativeRouteHandler() {
  const navigate = useNavigate();

  useEffect(
    () =>
      platform.app.onRoute((route) => {
        const target = notificationRoute(route);
        if (target !== null) void navigate(target);
      }),
    [navigate],
  );

  return null;
}
