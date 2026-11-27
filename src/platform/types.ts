/**
 * ADR-12: the platform layer. Feature code talks to this interface only; the
 * web implementation lives in ./web.ts and the native (Capacitor) one in
 * ./native.ts, chosen once in ./index.ts. Nothing outside src/platform/ may
 * touch the Notification, PushManager or Capacitor APIs directly.
 */

/** What the system says about notifications for this app on this device. */
export type PermissionStatus = 'granted' | 'denied' | 'prompt' | 'unsupported';

/**
 * Whether this device can hold a Web Push subscription at all:
 * - unsupported: the browser has no Push API (e.g. iPhone Safari outside the
 *   home screen app), or this is the native app (local notifications only);
 * - not-configured: the build has no VAPID public key.
 */
export type PushAvailability = 'available' | 'unsupported' | 'not-configured';

/** A browser push subscription, reduced to what the app needs. */
export interface BrowserSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
  /** The application server key it was made with (base64url), if known. */
  serverKey: string | null;
  unsubscribe: () => Promise<boolean>;
}

/** The browser side of Web Push: the service worker's push manager. */
export interface PushBrowser {
  current: () => Promise<BrowserSubscription | null>;
  subscribe: (serverKey: string) => Promise<BrowserSubscription>;
}

/** The rest timer in the notification bar (N6, native only). */
export interface NativeRestTimerRequest {
  /** The in-app timer's start instant: identifies this rest. */
  id: number;
  endsAt: number;
  /** The longest the rest may run (max rest seconds), as an instant. */
  maxEndsAt: number;
  stepSeconds: number;
  texts: {
    title: string;
    plusLabel: string;
    skipLabel: string;
    overTitle: string;
    overBody: string;
    ongoingChannel: string;
    overChannel: string;
  };
}

/** A game notification scheduled on the device (N7, native only). */
export interface GameNotification {
  /** Stable per type and game day, so re-planning replaces instead of duplicating. */
  id: number;
  at: Date;
  title: string;
  body: string;
  route: string;
  /** The Android channel's name (Settings -> Apps -> THE SYSTEM -> Notifications). */
  channelName: string;
}

/** What the native side holds: changed by the shade's +15 s / Skip and the alarm. */
export interface NativeRestTimerState {
  id: number;
  endsAt: number;
  status: 'running' | 'over' | 'skipped';
}

/** What Android currently allows the app (N8, Settings -> Notifications -> Reliability). */
export interface ReliabilityStatus {
  notifications: boolean;
  /** Alarms may fire at their exact time. */
  exactAlarms: boolean;
  /** Battery optimisation is off for the app (Android: "Unrestricted"). */
  batteryUnrestricted: boolean;
}

/** The Android settings screen that fixes one of them. */
export type ReliabilityTarget = 'notifications' | 'exactAlarms' | 'battery';

export interface Platform {
  kind: 'web' | 'native';
  notifications: {
    /** How notifications reach this device: Web Push, or scheduled locally. */
    delivery: 'web-push' | 'local';
    permission: () => Promise<PermissionStatus>;
    /** Shows the system prompt. Only ever called after the explanation. */
    requestPermission: () => Promise<PermissionStatus>;
    /**
     * N7: make the device's scheduled game notifications exactly this list
     * (new ones added, changed ones replaced, the rest cancelled). Call only
     * with permission granted, or with [] to cancel all. The web does nothing:
     * the server sends Web Push there.
     */
    scheduleGame: (items: readonly GameNotification[]) => Promise<void>;
  };
  push: {
    availability: () => PushAvailability;
    /** The VAPID public key (base64url), or null when not configured. */
    serverKey: string | null;
    browser: PushBrowser;
  };
  restTimer: {
    /** Post or update the countdown and its exact rest-over alarm. */
    show: (request: NativeRestTimerRequest) => Promise<void>;
    clear: () => Promise<void>;
    current: () => Promise<NativeRestTimerState | null>;
    /** The shade or the alarm changed the timer while the app runs. */
    onChange: (handler: (state: NativeRestTimerState | null) => void) => () => void;
  };
  reliability: {
    /** Null where it does not apply (the web). */
    status: () => Promise<ReliabilityStatus | null>;
    open: (target: ReliabilityTarget) => Promise<void>;
  };
  app: {
    /**
     * The Android back button. Registering a handler replaces the system's
     * default (go back, or close the app). Returns the unregister function.
     * The web has no such button: nothing is ever called there.
     */
    onBackButton: (handler: (canGoBack: boolean) => void) => () => void;
    exit: () => void;
    /** A tapped notification asked to open this route (also when it launched the app). */
    onRoute: (handler: (route: string) => void) => () => void;
  };
}
