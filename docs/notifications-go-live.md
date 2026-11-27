# Phase 2.5 go-live: notifications and the Android app (you run every step)

Claude never runs anything against the hosted project, never pushes to GitHub
and never installs on your phone. Every step below is yours, in order, in a
PowerShell window in the project folder. Stop at the first step that does not
look as described and send me what you see.

**This is Part B of [final-acceptance.md](final-acceptance.md). Do not start
it before Part A there has passed.**

Placeholders are in `<angle brackets>`. Replace them with your own values only
in your own terminal, dashboard and local files. Never commit or paste real
secrets anywhere else.

## Rollback, at hand before you start

Everything in this phase is additive: the Phase 2 app keeps working on the new
database, and nothing here changes game data. The one thing that acts on its
own is the dispatch job. To pause it at any moment, without touching data
(dashboard → SQL Editor):

```sql
select cron.unschedule('dispatch-due-notifications');
```

To resume it later:

```sql
select cron.schedule(
  'dispatch-due-notifications',
  '* * * * *',
  $cron$select public.dispatch_due_notifications()$cron$
);
```

- A bad frontend deploy: Vercel → Deployments → the previous deployment →
  **Instant Rollback**.
- The Edge Function: with the job unscheduled, nothing calls it.
- The Android app: uninstalling it removes its scheduled notifications.
- Do not improvise a database restore. The backups from step 1 are the last
  resort; send me the error first.

## Before you start

- Part A of `final-acceptance.md` passed.
- `git status` shows a clean tree on branch `phase-2.5`.
- Start between **09:00 and 20:00 your time**: before the earliest warning
  (21:00 in Lenient) and far from the 03:00 rollover.
- Do the database push (step 3) and the Vercel deploy (step 9) on the same day.
  The Phase 2 app works on the new database in between.

## 1. Back up the hosted database (outside the repo)

Supabase CLI 3.4 commands default to the **local** stack; `--remote` targets
the linked project. Each asks for the database password (dashboard → Project
Settings → Database).

```powershell
New-Item -ItemType Directory -Force "$HOME\TheSystem-backups"
```

```powershell
npx supabase db dump --remote -f "$HOME\TheSystem-backups\phase2-schema.sql"
```

```powershell
npx supabase db dump --remote --data-only -f "$HOME\TheSystem-backups\phase2-data.sql"
```

```powershell
npx supabase db dump --remote --role-only -f "$HOME\TheSystem-backups\phase2-roles.sql"
```

Check the data dump holds your history (it prints lines, not nothing):

```powershell
Select-String -Path "$HOME\TheSystem-backups\phase2-data.sql" -Pattern "xp_events" | Select-Object -First 3
```

## 2. Enable the two extensions (dashboard)

Dashboard → Database → Extensions: search **pg_cron** and **pg_net** and switch
both on if they are off (pg_net into the `extensions` schema, which is the
default offered). The migration also asks for them (`create extension if not
exists`), so this only makes sure the push cannot stumble on it.

## 3. Check, then push the database

```powershell
npx supabase migration list --remote
```

The **Remote** column must end at `20261127000100` and the **Local** column
must list exactly these 6 beyond it:

| #   | Migration                                    |
| --- | -------------------------------------------- |
| 1   | `20261128000100_game_config_v3.sql`          |
| 2   | `20261128000200_notifications_schema.sql`    |
| 3   | `20261128000300_notifications_functions.sql` |
| 4   | `20261129000100_send_push_support.sql`       |
| 5   | `20261130000100_notification_plan_input.sql` |
| 6   | `20261130000200_native_horizon.sql`          |

```powershell
npx supabase db push --remote --dry-run
```

It must print the same 6 and change nothing. Then:

```powershell
npx supabase db push --remote
```

Answer `y`. Each migration runs in its own transaction; if one fails it is
rolled back and the push stops. **If it fails: stop, do not retry, and send me
the full output.**

After the push the dispatch job runs every minute but does nothing: it has no
function URL and no secret yet (steps 4 to 7).

## 4. Generate the hosted push secrets (outside the repo)

```powershell
npm run notifications:hosted-keys -- "$env:USERPROFILE\keys"
```

It writes `%USERPROFILE%\keys\the-system-push-secrets.env` and prints one
value: the **public** key. Copy that public key somewhere handy for step 8.
It never prints a secret, refuses a folder inside the repo, and refuses to
overwrite an existing file.

Open the file in Notepad and change `VAPID_SUBJECT` to `mailto:` plus an
address the push services may contact, e.g. `mailto:<you>@<your-domain>`.

**Back up this file** with your keystore backup. If it is lost you generate a
new one, and every browser has to switch notifications on again.

| Secret                              | Lives in                                                                  |
| ----------------------------------- | ------------------------------------------------------------------------- |
| VAPID private key (`VAPID_KEYS`)    | That file; then Supabase function secrets (step 5)                        |
| Dispatch secret (`DISPATCH_SECRET`) | That file; function secrets (step 5); Supabase Vault (step 7)             |
| VAPID public key                    | Vercel env `VITE_VAPID_PUBLIC_KEY` (step 8). Public by design             |
| Android keystore and its password   | `%USERPROFILE%\keys\` and `android\keystore.properties` (docs/android.md) |

## 5. Set the function's secrets

```powershell
npx supabase secrets set --env-file "$env:USERPROFILE\keys\the-system-push-secrets.env"
```

Then list them: three names (`VAPID_KEYS`, `VAPID_SUBJECT`, `DISPATCH_SECRET`)
with digests, never values:

```powershell
npx supabase secrets list
```

If the CLI says the project is not linked, add `--project-ref <your-project-ref>`
to both commands (the ref is the first part of your project URL).

## 6. Deploy the function

```powershell
npx supabase functions deploy send-push --no-verify-jwt
```

The database calls the function with the shared secret, not with a user JWT,
so Supabase's gateway must not ask for one. `supabase/config.toml` already
says so (`verify_jwt = false`); the flag says it again on the command line, so
the deploy cannot depend on the config being picked up.

Check that the **function itself** answers and refuses a caller without the
secret. The status alone is not enough: the gateway also answers `401` when
JWT verification is still on, and then every dispatch would fail silently. So
this prints the response body and the status:

```powershell
curl.exe -s -X POST -H "Content-Type: application/json" -d "{}" -w " HTTP %{http_code}" "https://<your-project-ref>.supabase.co/functions/v1/send-push"
```

Expected, exactly:

```
{"error":"unauthorized"} HTTP 401
```

Any other status, **or any other body** (for example a gateway message such as
`Missing authorization header` or `Invalid JWT`): stop before step 7 and send
me the output. A gateway body means JWT verification is still on.

## 7. Create the two Vault secrets, then run the hosted check

Use the dashboard's **Vault** screen, so the secret is never typed into the
SQL Editor: Dashboard → Integrations → **Vault** → Secrets (older dashboards:
Project Settings → Vault; the dashboard search finds "Vault" if the menu has
moved). Add two secrets with **Add new secret**. The names must match exactly:

| Name                            | Secret value                                                           |
| ------------------------------- | ---------------------------------------------------------------------- |
| `notifications_send_push_url`   | `https://<your-project-ref>.supabase.co/functions/v1/send-push`        |
| `notifications_dispatch_secret` | The `DISPATCH_SECRET` value from your secrets file (all after the `=`) |

The description is optional. Both must appear in the list by name afterwards.

Fallback, **only if the Vault screen is missing or fails**: Dashboard → SQL
Editor → **New query**, paste this, replace the two placeholders, run it once.

```sql
select vault.create_secret(
  'https://<your-project-ref>.supabase.co/functions/v1/send-push',
  'notifications_send_push_url');
select vault.create_secret(
  '<DISPATCH_SECRET value>',
  'notifications_dispatch_secret');
```

If you used the fallback, remove the secret from the editor straight away:
select all the text in that tab and delete it, then delete the query itself
(the SQL Editor keeps unsaved queries under Private; ⋯ → Delete), so it stays
neither in the tab nor in the query history.

**Straight after** creating the two secrets (either way), run the hosted check: SQL Editor → paste all of
`supabase/tests/hosted_readonly_check.sql` → Run. Every row must read **PASS**
and the last one `ALL CHECKS | PASS | 17 of 17 passing`, including:

- _All 20 tables exist_, _RLS enabled on every public table_;
- _authenticated can EXECUTE exactly the 30 RPCs_, _anon can EXECUTE no RPC_;
- _Read RPCs pinned to the caller_ (three of them);
- _Latest migration applied_ (native horizon, 20261130000200);
- _Notification dispatch scheduled every minute (pg_cron + pg_net)_;
- _Every hunter has notification preferences_;
- _Dispatch secrets exist in Vault (names only)_: it checks the two names and
  never reads or prints their values.

It is one read-only `SELECT`. Any **FAIL**: run the rollback line at the top
(unschedule), stop, and send me the failing row.

## 8. Vercel: add the public key

Vercel → your project → Settings → Environment Variables → add
`VITE_VAPID_PUBLIC_KEY` = the public key from step 4, for **Production**. The
two Supabase variables do not change. Without this key the site says
"Notifications are not set up on this server." and nothing subscribes.

## 9. Deploy the frontend (same day as step 3)

Vercel builds from **thesystemsolo**. Phase 2.5 lives on `phase-2.5`; `main`
is its ancestor, so this is a fast-forward:

```powershell
git checkout main
```

```powershell
git merge --ff-only phase-2.5
```

```powershell
git push solo main
```

Wait for the deployment to read _Ready_. If Vercel built before step 8's
variable existed, **Redeploy** the latest deployment so the build picks it up.
Open the production URL on the PC: Settings shows a **Notifications** link.

## 10. PWA push on the PC (desktop Chrome)

Open the production URL in desktop Chrome, close the tab, open it again (the
service worker updates on the second load). Settings → Notifications →
**Receive on this device** → Continue → Allow. The status reads "Allowed. This
device receives notifications." and this browser appears under Subscribed
devices, marked "This device".

**Not on the Android phone.** By design the phone gets its notifications from
the native app only (step 11), so nothing arrives twice. Leave notifications
off in the phone's PWA. If the phone's PWA was ever subscribed:

- in the PWA on the phone: Settings → Notifications → **Stop on this device**;
- or, if the PWA is no longer on the phone: on the PC, Settings →
  Notifications → Subscribed devices → **Remove** next to the phone.

Afterwards Subscribed devices lists the PC and no phone.

## 11. Build and install the Android app

Follow [docs/android.md](android.md): `.env.android.local` (hosted values),
the keystore, then:

```powershell
npm run android:apk
```

Install `android\app\build\outputs\apk\release\app-release.apk` on the phone,
sign in, then Settings → Notifications → **Receive on this device** → Continue
→ Allow, and set both Reliability rows right (Battery: Unrestricted). This is
the phone's only source of notifications (step 10).

## 12. The acceptance checks

Go on with **Part C** of [final-acceptance.md](final-acceptance.md).

## If something goes wrong

| What you see                                      | Do                                                                               |
| ------------------------------------------------- | -------------------------------------------------------------------------------- |
| `db push` fails                                   | Stop. Nothing later applies. Send me the output.                                 |
| Hosted check FAIL                                 | Unschedule (top of this page). Send me the row.                                  |
| Step 6 prints anything but the exact body and 401 | Stop before step 7. Send me the output.                                          |
| A notification arrives twice on the phone         | The phone's PWA is subscribed: remove it (step 10). The app alone serves it.     |
| Notifications arrive at wrong times               | Unschedule. Your data is untouched. Send me which and when.                      |
| Site says "not set up on this server"             | Step 8 is missing or the build is older than it: Redeploy.                       |
| The Phase 2.5 site misbehaves                     | Vercel → previous deployment → Instant Rollback. The database can stay as it is. |
