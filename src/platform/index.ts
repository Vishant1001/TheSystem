import { Capacitor } from '@capacitor/core';
import { nativePlatform } from './native';
import { webPlatform } from './web';
import type { Platform } from './types';

/**
 * The one platform instance (ADR-12), chosen once at load: the Android app
 * (Capacitor) or the browser. Feature code imports this, never Capacitor.
 */
export const platform: Platform = Capacitor.isNativePlatform() ? nativePlatform : webPlatform;

export type {
  BrowserSubscription,
  GameNotification,
  NativeRestTimerRequest,
  NativeRestTimerState,
  PermissionStatus,
  Platform,
  PushAvailability,
  PushBrowser,
  ReliabilityStatus,
  ReliabilityTarget,
} from './types';
