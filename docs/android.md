# THE SYSTEM on Android (Phase 2.5)

The Android app is the same web app wrapped by Capacitor 8 (ADR-11). The APK
carries its own copy of the built app and talks to the hosted Supabase
project. It never registers a service worker or a Web Push subscription.
Updating the app means building a new APK and installing it over the old one.

Placeholders below are in `<angle brackets>`. Replace them with your own
values in your local files only. Never commit or paste real passwords or keys.

## Step 1: Android Studio (once)

1. Install **Android Studio Otter (2025.2.1) or newer** from
   https://developer.android.com/studio (this PC has 2025.3). Keep the default
   install path `C:\Program Files\Android\Android Studio`.
2. Open it once and finish the setup wizard (Standard). It installs the
   Android SDK to `%LOCALAPPDATA%\Android\Sdk`.
3. In Android Studio: **Settings → Languages & Frameworks → Android SDK**.
   - **SDK Platforms**: tick **Android 16 (API 36)**.
   - **SDK Tools**: tick **Android SDK Build-Tools 36** and **Android SDK
     Platform-Tools**.
   - Click **Apply**.

No separate JDK is needed. Android Studio bundles JDK 21 (its "JBR"), and
`npm run android:apk` uses it when `JAVA_HOME` is not set. The Java 8 on your
PATH is too old for Gradle and is not used. Node.js 22 or newer is needed
(Capacitor 8).

The project pins Capacitor 8.6.3, Gradle 8.14.3, Android Gradle Plugin 8.13.0,
compile/target SDK 36 and minimum SDK 24 (Android 7). The first build
downloads Gradle's own pieces and takes a few minutes.

## Step 2: the signing key (once; back it up)

Android installs an update only if it is signed with the same key as the
installed app. You create the key once, outside the project folder.

1. Open **PowerShell** and create the folder for it:

   ```powershell
   New-Item -ItemType Directory -Force "$env:USERPROFILE\keys"
   ```

2. Create the keystore. `keytool` asks for a password twice. Choose a strong
   one; type it only at the prompt, never on the command line. The command
   then asks no further questions.

   ```powershell
   & "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe" -genkeypair -v -keystore "$env:USERPROFILE\keys\the-system-release.jks" -storetype PKCS12 -alias the-system -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=THE SYSTEM"
   ```

   This keystore type (PKCS12) uses one password for the store and the key.

3. **Back up, today, two things:**
   - the file `%USERPROFILE%\keys\the-system-release.jks`: to a USB stick or a
     cloud drive you trust;
   - the password: in your password manager, not next to the file.

   If the key is lost, you can still install a new APK, but only after
   uninstalling the app. Your game data is safe on the server; only what the
   phone keeps locally (e.g. an unfinished workout draft) is lost.

## Step 3: the two local files (once)

Both files are gitignored. Create them in the project folder with a plain
text editor (e.g. Notepad; save as "All files", UTF-8).

**`.env.android.local`** (project root): the hosted project's public values,
the same two that Vercel uses (Supabase dashboard → Project Settings → API):

```
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<your-anon-public-key>
```

An Android build refuses to run if the URL is missing or points at the local
stack.

**`android\keystore.properties`**: where the key is, and its password. Use
forward slashes in the path (backslashes are escape characters in this file):

```
storeFile=C:/Users/<your-windows-user>/keys/the-system-release.jks
storePassword=<the-keystore-password>
keyAlias=the-system
keyPassword=<the-keystore-password>
```

| What                          | Where it lives                                              | Committed? |
| ----------------------------- | ----------------------------------------------------------- | ---------- |
| Release keystore              | `%USERPROFILE%\keys\the-system-release.jks` + your backup   | Never      |
| Keystore password             | `android\keystore.properties` + your password manager       | Never      |
| Hosted Supabase URL, anon key | `.env.android.local` (public values; RLS protects the data) | Never      |

## Step 4: build the APK

From the project folder:

```powershell
npm run android:apk
```

It checks the signing setup (the keystore must be outside the repo), builds
the web app for Android against the hosted project, copies it into the
Android project, runs Gradle, and verifies the signature. It ends with:

`Signed APK <version> (version code <n>)` and the path
`android\app\build\outputs\apk\release\app-release.apk`.

The version code is the number of seconds since 2026-01-01 UTC at build time,
so every new build installs over the previous one, whatever happens to the
git history. The version name shows the commit, with `-dirty` when there were
uncommitted changes.

This build writes the same `dist\` folder as the web build: run
`npm run build` again before a web preview.

## Step 5: get it onto the phone

Pick one:

- **USB cable**: plug the phone in, choose **File transfer** on the phone,
  and copy `app-release.apk` into the phone's **Download** folder in
  File Explorer.
- **Cloud drive**: upload `app-release.apk` to Google Drive (or similar) and
  download it on the phone.

## Step 6: allow the install and install

1. On the phone, open the **Files** app (or Drive), go to **Downloads** and
   tap `app-release.apk`.
2. The first time, Android says the app can't install apps from this source.
   Tap **Settings**, switch on **Allow from this source**, and go back. (You
   can also find it later under **Settings → Apps → Special app access →
   Install unknown apps → Files**.)
3. Tap **Install**. If Play Protect warns about an unknown developer, tap
   **More details → Install anyway**. It warns because the app is not from
   the Play Store; you signed it yourself.
4. Open **THE SYSTEM** and sign in with your hosted account.

You can switch "Allow from this source" off again afterwards; switch it back
on for the next update.

**Updating**: build a new APK (Step 4) and install it the same way (Steps
5–6). Android keeps the app's data and your sign-in.

Alternative with USB debugging on (Developer options): from the project folder

```powershell
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" install -r android\app\build\outputs\apk\release\app-release.apk
```

## What the app does differently from the PWA

- No service worker and no Web Push. Notifications are local: switch them on
  in Settings → Notifications (the app explains first, then Android asks).
- Rest timer in the notification bar: a silent countdown titled with the
  exercise, with **+15 s** and **Skip**; when it ends, "[REST OVER] Next set."
  with sound and vibration, even with the screen locked or the app swiped
  away. Swiping the countdown away does not cancel the alert.
- Game notifications (warning, final hour, trial deadline, daily quest) are
  scheduled on the phone for the next 72 hours and re-planned whenever the app
  runs. Two consequences: a phone that never opens the app gets nothing after
  three days, and something done on another device (quests completed on the
  PC) only reaches this phone's plan the next time the app opens here.
- No duplicates by design: on the Android phone only this app delivers
  notifications. Web Push is for other devices (the PC's browser). Never
  switch notifications on in the phone's PWA; if it was ever subscribed there,
  each game notification arrives twice until you remove it: PWA → Settings →
  Notifications → Stop on this device (or Remove that device from another
  device's list).
- Settings → Notifications → **Reliability** shows whether Android allows
  exact alarms and whether battery optimisation is off for the app, with a
  button into the right Android settings. Set Battery to **Unrestricted**;
  some phone makers add their own "sleeping apps" or "auto-start" lists.
  "Force stop" in Android's settings cancels the app's alarms until it is
  opened again (Android's design).
- While you type, the bottom navigation and the rest bar hide, so the keyboard
  never pushes them over the form.
- The Android back button goes back through the app, closes the app from its
  first screen, and does nothing on the Report and Penalty gates.
- Edge to edge: the abyss background runs behind the status and navigation
  bars, with light icons. The splash screen is the app icon on the abyss.

## Icons

The launcher icons are generated from `public/logo.svg`, like the PWA icons,
and committed. After changing the logo:

```powershell
npm run android:icons
```
