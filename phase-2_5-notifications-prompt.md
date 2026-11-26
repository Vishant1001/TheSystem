# THE SYSTEM — Phase 2.5 Build Brief: Notifications + Native Android (for Claude Code)

You are continuing as my senior full-stack engineer on The System. Phase 2 is live on hosted with my real data. This brief adds **notifications**: Web Push for the PWA, and a **native Android app (Capacitor)** that shows the **rest timer as a live countdown in the notification bar**.

Everything from Phase 1 and Phase 2 still stands: both briefs, `docs/decisions.md`, ADR-1…7 (and the amended ADR-4), the award path, parity vectors, `db:verify` / `db:verify:clock`, local-only simulators, forward-only migrations, and me running every hosted step. Add each decision from this phase to `docs/decisions.md` in every step's commit.

---

## 0. Working protocol

1. **No code yet.** First reply with (a) your understanding of the scope in 10–15 bullets, (b) contradictions or gaps, including anything in the repo that conflicts (e.g. the current service-worker strategy), (c) questions, (d) **verified facts** for the platform claims in section 4. Check current docs, don't rely on memory. Wait for my answers.
2. Build in **Steps N1 – N8** (section 7), one at a time, and stop after each with a report: what you built, files changed, how I verify it, deviations. Wait for **"continue"**.
3. Ask whenever architecture, platform behaviour or game rules are ambiguous.

## 1. Hard rules

All previous hard rules apply. New:

- **No Firebase, no FCM SDK, no third-party push service** (OneSignal etc.). Web Push uses VAPID directly. The native app uses **local notifications only**.
- **No Android foreground service.** The live countdown must be drawn by the system (notification chronometer), not by a running service.
- **Never ask for notification permission on load.** Only ask when I switch a notification on in Settings, with a short explanation first.
- **Secrets never in the repo or the frontend:** VAPID private key, the dispatch shared secret, the Android keystore and its passwords. Generated or stored locally, gitignored, and the keystore lives **outside the repo folder**. Document where each one lives.
- **New dependencies are limited to:** `@capacitor/core`, `@capacitor/cli`, `@capacitor/android`, `@capacitor/local-notifications`, `@capacitor/app`, `@capacitor/status-bar`, plus one Web Push library for the Edge Function (propose which, with reasons). Anything else, ask first.
- The hosted steps (enabling extensions, Vault secrets, function deploy, `db push`, Vercel deploy) and the APK install are **mine**. You write the checklist.

## 2. Scope

### In scope
**A. Game notifications** (same rules on both platforms)

| Type | When | Condition | Default |
|---|---|---|---|
| Penalty warning | At the warning time of the mode in effect today (21:00 Lenient, 23:00 Standard/Hardcore) | Any core quest incomplete; not a rest or safe day | on |
| Final hour | 02:00 local game time | Same condition | on |
| Trial deadline | 2 h before an active Survival Trial's deadline | Trial still active | on |
| Daily quest arrival | My chosen time (default 08:00) | Game day has ≥1 core quest; not a safe day | on |
| Rest over | When the rest timer ends | Native only (see B) | on |

- All copy lives in `src/copy/system.ts`, in System voice, e.g. `[WARNING] Daily quest incomplete. Penalty Zone in 4 hours.` / `[FINAL HOUR] 1 hour until the Penalty Zone.` / `[TRIAL] 2 hours left: Survival circuit.` / `[DAILY QUEST] The daily quest has arrived.` / `[REST OVER] Next set.`
- Tapping a notification opens the app on the right screen (Quests, the trial, the logger).
- **Notifications settings screen:** a toggle per type, the morning time, and on web the list of subscribed devices with "Remove". Changes apply immediately, not versioned (they're not game rules).
- All times and offsets (2 h, 02:00, default 08:00) go in `game-config.json`.

**B. Native Android app (Capacitor)**
- Wraps the existing web build. It's the same app with the same Supabase backend. The PWA keeps working for other devices.
- **Rest timer in the notification bar:** an ongoing, silent notification with a **live countdown** (`setUsesChronometer` + `setChronometerCountDown`, `when` = end time) titled with the exercise, e.g. `Rest · Barbell Full Squat`, with actions **+15 s** and **Skip**. At the end, an **exact** "Rest over" alert with sound and vibration fires even with the screen off, and replaces the ongoing notification (a chronometer counts upward past zero, so it must never be left running).
- The in-app rest timer and the notification stay in sync both ways (+15 s or Skip from the notification updates the app, and vice versa).
- Game notifications (table above) are scheduled as **local notifications** from the app's current snapshot. They're rescheduled on every snapshot refresh and cancelled as soon as the condition stops holding (e.g. core quests done → cancel tonight's warning and final hour).
- A native app doesn't receive Web Push. The native build must never register a Web Push subscription.

### Out of scope (do NOT build)
iOS native, Play Store publishing, Live Updates/OTA services, FCM, widgets, Wear OS, notification sounds beyond the system default, sound effects in-app, anything from Phase 3 (diet depth) or later.

## 3. Architecture decisions (proposed: challenge them in step 0)

**ADR-8: One planner, two schedulers.** A pure engine function `plannedNotifications(snapshot, prefs, now, config)` returns `[{ type, fireAt (instant), title, body, route }]` for the next 24 h. The native app schedules exactly this list locally. The server has an SQL twin for Web Push. **Parity vectors** cover both (DST nights, rollover, rest/safe days, mode changes, trial deadlines, done-vs-incomplete).

**ADR-9: Server-side Web Push dispatch.**
- Supabase Cron runs `dispatch_due_notifications(p_now timestamptz default now())` **every minute**. Minute precision is enough for game notifications.
- The function is not client-executable, takes an injectable `p_now` for tests, and finds due notifications for every hunter with at least one push subscription.
- It records each in `notification_log` with unique `(user_id, type, game_date)`, so each fires at most once and a missed minute still sends within a 10-minute grace window.
- It makes **one** `pg_net` call to the Edge Function `send-push` **only when something is due**. This avoids invoking an Edge Function every minute.
- Auth between them is a shared secret stored in **Vault**.
- `send-push` loads subscriptions with the service role, sends with VAPID, deletes subscriptions that return 404/410, and records `last_success_at` / `failure_count`.
- Delivery is at-most-once. Document that trade-off.

**ADR-10: Server reads need per-user internal helpers.** Existing definer functions are pinned to `auth.uid()`. The dispatcher needs internal variants that take a `user_id`, and those must be **unreachable by `authenticated`/`anon`**. Extend the privilege catalog check, and add an RLS proof case showing no client can trigger dispatch or read another hunter's subscriptions.

**ADR-11: Bundled native assets.**
- The APK ships the built `dist/` and does not load the Vercel URL via `server.url`, so the JS and native plugins always match and it works offline.
- Updating the app = `npm run android:apk` → reinstall. Document this as a known trade-off.
- If you think `server.url` is acceptable for a personal sideloaded app, argue it in step 0, but bundled is the default.

**ADR-12: Platform layer.** `src/platform/` exposes one interface (`notifications.requestPermission`, `scheduleGameNotifications`, `restTimer.start/extend/skip/stop`, `onRestTimerAction`). It has a **web** and a **native** implementation chosen via `Capacitor.isNativePlatform()`. Feature code never imports Capacitor directly.

## 4. Platform facts to verify in step 0 (report each, with source)
1. Can the PWA's service worker get `push` / `notificationclick` handlers under the current `vite-plugin-pwa` strategy, or is a switch to `injectManifest` needed? What does the switch change for caching?
2. Does Supabase Cron on hosted (and on the local CLI stack) support the schedules needed? Is `pg_net` available on both? How are `pg_cron` / `pg_net` enabled — in a migration or in the dashboard?
3. Which Web Push library works in the Supabase Edge Runtime (Deno) with VAPID + payload encryption?
4. On Android 12/13/14/15+: what's needed for an **exact** rest-over alert with the screen off (`SCHEDULE_EXACT_ALARM` vs `USE_EXACT_ALARM`, `setExactAndAllowWhileIdle`), plus `POST_NOTIFICATIONS` at runtime? Does `@capacitor/local-notifications` reach exact timing, or is a small custom plugin required?
5. Does `@capacitor/local-notifications` restore scheduled notifications after a reboot? If not, what's needed?
6. Can a Capacitor app ship a **local custom plugin** (Kotlin inside the app module) for the chronometer notification + action buttons, without publishing an npm package?
7. A web page served over **http on a LAN IP is not a secure context**, so service workers/push won't work there. How do I test Web Push on my phone before deploy (desktop `localhost`, Vercel preview, or something else)?

## 5. Data model (propose exact DDL in N2)
- `notification_prefs` (`user_id` PK, one bool per type, `morning_time time`, `updated_at`). Owner RLS, written via RPC. Seeded with defaults for existing hunters (forward-only).
- `push_subscriptions` (`id`, `user_id`, `endpoint` unique, `p256dh`, `auth`, `device_label`, `created_at`, `last_success_at`, `failure_count`). Owner can read and delete their own. Insert via RPC only.
- `notification_log` (`user_id`, `type`, `game_date`, `fire_at`, `sent_at`, unique `(user_id, type, game_date)`). Append-only, readable by the owner.
- Client RPCs: `set_notification_prefs`, `register_push_subscription`, `remove_push_subscription`. Update the exact privilege list.

## 6. UX details
- **Settings → Notifications:** toggles, morning time, and a status line ("Allowed / Blocked by the phone / Not asked yet", with how to fix "Blocked"). On native, an extra **"Reliability"** card: exact alarms allowed? battery optimisation off? Deep-link to the relevant Android settings screens, with a one-line why. Many phones kill alarms otherwise.
- First enabling a toggle shows a short explanation, then the system permission prompt.
- Rest timer: the existing in-app bar stays. On native, starting it also posts the ongoing notification.
- The native app gets the existing icon set, the abyss background on splash and status bar, and the Android back button navigates back (and never exits from a gate screen).

## 7. Steps & acceptance criteria

**N1 Planner (engine):** `plannedNotifications` + config keys + tests + TS-side parity vectors.
✅ Tests cover DST nights (Berlin, both changes), the 03:00 rollover, rest and safe days, a mode change effective tomorrow, trial deadlines landing after the rollover, and everything-done → no warning.

**N2 Database:** tables, RPCs, per-user internal helpers, `dispatch_due_notifications(p_now)`, the SQL planner twin + parity, cron job + extensions in migrations (or documented manual steps if hosted requires the dashboard), RLS proof + privilege catalog + hosted check updates, smoke tests with injected `p_now` (at-most-once, 10-min grace, no call when nothing is due, prefs respected).
✅ `db:verify` and `db:verify:clock` green, parity on both sides.

**N3 Edge Function `send-push`:** VAPID, shared-secret check, batch send, 404/410 pruning, failure counting, local run instructions, tests with a mocked push endpoint.
✅ Push delivered to desktop Chrome on `localhost` end to end: cron → dispatch → function → notification shows → click opens the right route.

**N4 PWA client:** service-worker push and click handlers, permission UX, Notifications settings, device list, subscription lifecycle (re-subscribe if the browser rotates it, remove on sign-out).
✅ Browser walkthrough + tests. The production build still passes the existing dist/ checks.

**N5 Capacitor Android shell:** init, Android platform, the platform layer (ADR-12), icons/splash/status bar/back button, a production env build, `npm run android:apk` producing a **signed release APK** (keystore outside the repo, path and passwords via a gitignored local properties file), and clear Windows setup steps (Android Studio/SDK/JDK versions).
✅ I install the APK on my phone, sign in, and use every existing screen normally.

**N6 Native rest timer:** the local Kotlin plugin: ongoing chronometer countdown, +15 s / Skip actions, exact rest-over alert that replaces it, two-way sync with the in-app timer, a channel setup (silent ongoing vs. alerting rest-over).
✅ Manual device checklist: the countdown ticks in the notification bar with the app in the background and the screen off, +15 s/Skip work from the shade, rest-over fires on time with the screen off, nothing stays counting upward, and it survives the app being swiped away.

**N7 Native game notifications:** schedule the planner output locally, reschedule on every snapshot refresh, cancel when conditions clear, handle reboot, route on tap. The native app never registers Web Push.
✅ Using `sim:days` locally or the dev build: completing the last core quest cancels tonight's warning and final hour; activating Sick mode cancels the rest; a new trial schedules its 2-hour warning.

**N8 Hardening + go-live checklist:** tests, lint, build, `db:verify`, the Reliability card, the README (how to update the APK), and `docs/notifications-go-live.md` for me:
- back up hosted;
- enable extensions if needed;
- create the Vault secrets;
- set the Edge Function secrets;
- deploy `send-push`;
- `db push`;
- run the hosted check;
- Vercel deploy;
- build and install the APK;
- grant permissions and the reliability settings;
- run a 10-minute notification test plan.

Include rollback steps (disable the cron job without touching data).
✅ All green. **Stop after the checklist.** I run the hosted steps and the install.

## 8. Definition of done
On my Android phone, the installed app shows my rest timer counting down in the notification bar, alerts me when rest is over (even with the screen locked), warns me at 23:00 and 02:00 when my daily quest is incomplete (and stays quiet when it's done), reminds me 2 h before a trial expires, and greets me with the daily quest in the morning. The PWA gets the same game notifications via Web Push. No Firebase, no secrets in the repo, and all game data still flows through the existing audited paths.

---

**Start with step 0: summarize, flag gaps and conflicts, verify the section 4 facts, ask questions. No code yet.**
