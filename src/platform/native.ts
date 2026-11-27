import { App } from '@capacitor/app';
import type { Platform } from './types';

/**
 * The native Android implementation (ADR-12, N5). The APK never registers a
 * service worker or a Web Push subscription (step 0), so push is unavailable
 * here by design. Local notifications (permission, game notifications, the
 * rest timer) join in N6/N7 with @capacitor/local-notifications; until then
 * the app reports notifications as unavailable on this device.
 */
export const nativePlatform: Platform = {
  kind: 'native',
  notifications: {
    permission: () => 'unsupported',
    requestPermission: () => Promise.resolve('unsupported'),
  },
  push: {
    availability: () => 'unsupported',
    serverKey: null,
    browser: {
      current: () => Promise.resolve(null),
      subscribe: () => Promise.reject(new Error('PUSH_UNAVAILABLE')),
    },
  },
  app: {
    onBackButton: (handler) => {
      const listener = App.addListener('backButton', (event) => {
        handler(event.canGoBack);
      });
      return () => {
        void listener.then((registered) => registered.remove());
      };
    },
    exit: () => {
      void App.exitApp();
    },
  },
};
