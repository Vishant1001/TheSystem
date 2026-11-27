# Final acceptance: one pass, in order (Phase 2 logger + Phase 2.5)

Every hands-on device and browser check of Phases 2 and 2.5 happens here, once,
instead of after each step (decision recorded after N5). Do the parts in
order. **Nothing in Part B may be run before Part A has passed.**

How to use it: tick each item when you see the expected result. If an item
fails, stop that part, send me what its "If it fails, send me" line asks for,
and do not go on to the next part.

What was already proven without you (emulator API 36 and 34, and tests; see
`docs/decisions.md`): the permission flow, the rest countdown and exact
rest-over alarm with the screen off, shade +15 s / Skip, swipe-away, app
killed, reboot, scheduled game notifications and their cancellation, the
Reliability card, the back button and gates. This pass covers what only a
real phone, a real browser and the hosted project can show.

---

## Part A — local, before anything touches hosted

Nothing here touches the hosted project. You need the local stack.

### A0. Start the local stack with push enabled

```powershell
npx supabase start
```

```powershell
npm run notifications:local
```

```powershell
npx supabase stop
```

```powershell
npx supabase start
```

- [ ] **Expected:** the last command lists the services and does **not** name
      `edge_runtime` under "Stopped services".
- **If it fails, send me:** the output of the last `npx supabase start`.

### A1. Chrome push check, end to end (N3 + N4)

`npm run dev` has no service worker, so use the production build:

```powershell
npm run build
```

```powershell
npm run preview
```

1. In desktop Chrome open http://localhost:4173 and sign in with your local
   account.
2. Settings → Notifications → **Receive on this device**.
   - [ ] **Expected:** first the System's explanation, and only after
         **Continue** Chrome's own permission prompt. Nothing asked before
         that.
3. Allow.
   - [ ] **Expected:** "Allowed. This device receives notifications." and this
         browser listed under Subscribed devices, marked "This device".
4. Set **Daily quest arrives at** to the current time (it must be between
   03:00 and 20:59, on a day that is not a Sick/Travel day and has a core
   quest). Wait up to two minutes.
   - [ ] **Expected:** a Chrome notification "[DAILY QUEST] The daily quest has
         arrived."
   - It fires once per game day. If today's already fired, use the next one
     instead: leave a core quest open until your warning time (23:00 in
     Standard) and expect "[WARNING] Daily quest incomplete. Penalty Zone in
     4 hours."
5. Click the notification.
   - [ ] **Expected:** the app comes to the front on **Quests**.
6. Settings → **Sign out**, sign in again, open Settings → Notifications.
   - [ ] **Expected:** this browser is no longer listed (the subscription left
         with the sign-out); the status reads "Allowed, but this device is not
         receiving yet."

- **If it fails, send me:** which numbered step, a screenshot of the
  Notifications screen, and what Chrome shows under the padlock → Site
  settings → Notifications.

### A2. The Phase 2 logger on your phone, over home WiFi (the open 2.7 test)

Set-up is README §1.1 (`npm run dev:lan`, then the `Network:` address on the
phone, same WiFi). Then on the phone:

1. Log → Workout → **Start workout** → **+ Add exercise** → search
   `barbell squat` → pick it.
   - [ ] **Expected:** the exercise appears with empty Reps / kg fields.
2. Reps `5`, kg `60` → **Log set**.
   - [ ] **Expected:** set 1 listed; the rest timer bar appears above the
         bottom navigation, counting down.
3. While typing in Reps or kg:
   - [ ] **Expected:** you can see and reach the field and the **Log set**
         button; nothing covers them. The bottom bars are back when the
         keyboard closes.
4. Go to **Status**, then back to Log → **Resume workout**.
   - [ ] **Expected:** the set is still there and the timer is still counting.
5. Close the browser tab, reopen the address, Log → Resume workout.
   - [ ] **Expected:** the draft survived.
6. Log a second set, then **Finish workout**.
   - [ ] **Expected:** toasts for the Train quest and the workout; Log →
         Workout lists the session; Quests shows Train complete.
7. Log → Workout → tap the exercise.
   - [ ] **Expected:** its history with today's session.

- **If it fails, send me:** the step number, a screenshot, and the phone's
  browser (Chrome / Samsung Internet / ...).

### A3. What cannot be checked locally

The Android app only talks to the hosted project (a release build refuses a
local address), so everything that needs the real app on the real phone is in
Part C: sound and vibration, the lock screen, the phone maker's battery
manager, real Doze over hours, and the once-per-device check next to the PC's
Web Push.

- [ ] Part A passed: A0, A1 (all six), A2 (all seven).

---

## Part B — hosted go-live

Run [docs/notifications-go-live.md](notifications-go-live.md) top to bottom.
Keep its **Rollback** section open: the one line that pauses the dispatcher
without touching data is

```sql
select cron.unschedule('dispatch-due-notifications');
```

| Step | What                                       | Expected                                             | If it fails, send me                  |
| ---- | ------------------------------------------ | ---------------------------------------------------- | ------------------------------------- |
| 1    | Back up hosted                             | Three dump files; the data dump mentions `xp_events` | The command output                    |
| 2    | Extensions on                              | pg_cron and pg_net enabled                           | A screenshot of Database → Extensions |
| 3    | Migration list, dry run, push              | Exactly 6 migrations listed, then applied            | The full output; do not retry         |
| 4    | Generate hosted push secrets               | One file outside the repo; one public key printed    | The output (it contains no secret)    |
| 5    | Function secrets                           | `secrets list` shows the three names                 | The output                            |
| 6    | Deploy `send-push --no-verify-jwt`         | Exactly `{"error":"unauthorized"} HTTP 401`          | The whole line it printed             |
| 7    | Vault secrets (Vault UI), then the check   | `ALL CHECKS \| PASS \| 17 of 17 passing`             | The failing row (unschedule first)    |
| 8    | Vercel env `VITE_VAPID_PUBLIC_KEY`         | Variable saved for Production                        | A screenshot of the variable name     |
| 9    | Fast-forward `main`, push to thesystemsolo | Deployment _Ready_; Settings shows **Notifications** | Vercel's build log                    |
| 10   | PWA push on the PC; none on the phone      | PC listed under Subscribed devices, no phone         | A screenshot of Subscribed devices    |
| 11   | Build and install the APK                  | `Signed APK ...`; the app installs and opens         | The script's last 30 lines            |

- [ ] Part B passed: all eleven steps.

---

## Part C — on your real phone, against hosted

Have the PC nearby with the production site open in Chrome (Part B step 10
subscribed it to Web Push). The phone gets its notifications from the app
only.

### C1. Install and first run

- [ ] **Expected:** the icon is the System logo on dark; opening shows the logo
      on the dark splash, then _Hunter Access_, with no white flash; the dark
      background runs behind the status bar and the gesture bar.
- [ ] Sign in → **Status** with your real record.
- **If it fails, send me:** phone model, Android version, a screenshot.

### C2. Every screen

Visit each and do one real thing: Status; Quests (complete or undo a quest);
Log → Food (add an entry); Log → Workout (start, add an exercise, log a set,
finish); an exercise's history; Bosses; Settings; Safe Zones; Settings →
Notifications.

- [ ] **Expected:** everything behaves as in the PWA. While you type, the
      bottom navigation and the rest bar are hidden so the keyboard never
      pushes them over the form; they return when the keyboard closes.
- **If it fails, send me:** the screen, what you tapped, a screenshot.

### C3. Back button and gates

- [ ] Back from Quests, Log, Settings → goes to the previous screen.
- [ ] Back on the first screen (Status after opening) → the app closes.
- [ ] When a System Report or the Penalty Zone next appears (after a missed
      day): Back does nothing; only its own buttons leave it.
- **If it fails, send me:** where you were and where Back took you.

### C4. Permission and Reliability

1. Settings → Notifications → **Receive on this device**.
   - [ ] **Expected:** the explanation (it mentions the rest countdown), then
         Android's prompt, then "Allowed. This device receives notifications."
2. Reliability card.
   - [ ] **Expected:** Exact alarms: **Allowed**. Battery: **Optimised**, with
         **Open app settings**.
3. Tap it, set **Battery → Unrestricted** (wording varies by maker: "No
   restrictions", "Don't optimise"), return to the app.
   - [ ] **Expected:** Battery: **Unrestricted**, no button.
4. On Samsung, Xiaomi, OnePlus, Oppo, Huawei and similar: also look in the
   phone's own battery / app-launch settings for "Sleeping apps", "Auto-start"
   or "Background activity" and allow THE SYSTEM. An emulator cannot show what
   your phone maker adds here.

- **If it fails, send me:** phone model, Android version, a screenshot of the
  card and of the Android battery page for the app.

### C5. Rest timer in the notification bar

Start a workout and log a working set (rest 1:30 by default).

- [ ] Pull the shade down: "Rest · <exercise>" counting **down**, silent, with
      **+15 s** and **Skip**.
- [ ] **+15 s** in the shade → 15 seconds more there and in the in-app bar.
- [ ] In-app **+15 s** / **-15 s** → the shade follows.
- [ ] Lock the phone and wait.
  - **Expected:** "[REST OVER] Next set." **with sound and vibration, on time**
    (within a second or two of the countdown reaching zero), on the lock
    screen. The countdown is gone; nothing is left counting upward.
- [ ] Tap "[REST OVER]" → the app opens on the workout logger.
- [ ] Next set: swipe the app away from Recents during the rest, lock the
      phone → rest-over still arrives on time.
- [ ] Next set: swipe the **countdown** away in the shade → rest-over still
      arrives; the in-app bar was unaffected.
- [ ] Next set: **Skip** in the shade → the countdown goes, no rest-over, and
      the in-app bar is gone when you return.
- **If it fails, send me:** which line, expected time vs the time it arrived
  (or "never"), whether the screen was locked, phone model, and the Battery
  setting from C4.

### C6. Game notifications

Quick check first:

1. Settings → Notifications → **Daily quest arrives at** = three minutes from
   now (between 03:00 and 20:59). Lock the phone.
   - [ ] **Expected:** "[DAILY QUEST] The daily quest has arrived." at that
         minute, with sound. Tap → **Quests**.
   - It fires once per game day; if today's has fired, check tomorrow morning
     instead. Put the time back afterwards.

Then over one normal evening (Standard mode: warning 23:00, final hour 02:00):

2. Leave a core quest open, do not open the app after 22:00.
   - [ ] **Expected:** "[WARNING] Daily quest incomplete. Penalty Zone in 4
         hours." at 23:00.
3. Another evening: complete every core quest in the app before 23:00.
   - [ ] **Expected:** no warning and no final hour that night.
4. Next morning, without opening the app first:
   - [ ] **Expected:** the daily quest notification at your morning time (the
         app schedules three days ahead).
5. If a Survival Trial is ever active:
   - [ ] **Expected:** "[TRIAL] 2 hours left: <trial>" two hours before its
         deadline.

- **If it fails, send me:** which notification, expected vs actual time, when
  you last opened the app, phone model, and the C4 battery setting.

### C7. With the PWA: once per device, and stale plans

The phone app schedules its own notifications; the PC's browser gets Web Push
from the server. They do not know about each other, so by design the phone is
served by the app alone and its PWA is never subscribed (Part B step 10).

1. No duplicates. On the PC open Settings → Notifications, then take any one
   game notification (the C6 daily quest or an evening warning):
   - [ ] **Expected:** Subscribed devices lists the PC and **no phone**.
   - [ ] **Expected:** the notification arrives **once** on the phone (from the
         app).
   - [ ] **Expected:** the PC gets its own copy of the same notification via
         Web Push, in Chrome.
   - If the phone shows it twice, the phone's PWA is subscribed: remove it as
     in Part B step 10 and repeat this check.
2. Stale plan: complete the last core quest **on the PC** in the evening and
   do **not** open the phone app.
   - [ ] **Expected:** the PC gets no warning (the server knows). The phone
         **still** shows its 23:00 warning, because its plan is from the last
         time the app ran. Opening the phone app re-plans and clears what no
         longer applies. This is the accepted trade-off (decisions log).

- **If it fails, send me:** what arrived where and when, and which devices are
  listed under Subscribed devices in the PWA.

### C8. Sign-out

- [ ] In the app: Settings → Sign out, during a rest if you can.
  - **Expected:** the rest countdown disappears and no game notification of
    that account arrives afterwards.
- **If it fails, send me:** what still arrived and when.

### C9. Updating the app later

- [ ] Build a new APK (`npm run android:apk`) and install it over the old one.
  - **Expected:** it installs without uninstalling; you stay signed in.
- **If it fails, send me:** the installer's message.

- [ ] Part C passed.

---

## When all three parts pass

Tell me "final acceptance passed" with anything you noticed. I then mark the
pending rows in `docs/decisions.md` (2.7 phone test, N3/N4 Chrome check, N5
install, N6 and N7 device checklists) as done.
