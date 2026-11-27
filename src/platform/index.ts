import { webPlatform } from './web';
import type { Platform } from './types';

/**
 * The one platform instance (ADR-12). N5 adds the native implementation here,
 * picked with Capacitor.isNativePlatform(); until then every build is web.
 */
export const platform: Platform = webPlatform;

export type {
  BrowserSubscription,
  PermissionStatus,
  Platform,
  PushAvailability,
  PushBrowser,
} from './types';
