import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { platform } from '../../platform';
import { backAction } from './backButton';

/** Wires the Android back button to the router (a no-op on the web). */
export function NativeBackButton() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  // The handler is registered once; it reads the current route from here.
  const pathnameRef = useRef(pathname);

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  useEffect(
    () =>
      platform.app.onBackButton((canGoBack) => {
        const action = backAction(pathnameRef.current, canGoBack);
        if (action === 'back') void navigate(-1);
        else if (action === 'exit') platform.app.exit();
      }),
    [navigate],
  );

  return null;
}
