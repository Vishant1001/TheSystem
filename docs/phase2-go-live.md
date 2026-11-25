# Phase 2 go-live (you run every step)

Claude never runs anything against the hosted project. Every command below that says
`--remote` touches **TheSystem** on Supabase; run them yourself, in order, in a PowerShell
window in the project folder. Stop at the first step that does not look as described and send
me what you see.

## Before you start

- **Same day for the database push and the Vercel deploy** (decisions log, 2.3). Start between
  **09:00 and 20:00 your time**: before the earliest warning window (21:00 in Lenient) and far
  from the 03:00 rollover, so no day closes halfway through.
- Phase 2 rules apply to your account from the **game day after the push**. Days before it,
  including the push day and any day you have not closed yet, are judged by Phase 1 rules: no
  penalty, rest or safe status, no streak.
- The local rehearsal passed (2.9 report) and everything is committed: `git status` shows a
  clean tree.

## 1. Back up the hosted database (outside the repo)

The Supabase CLI 3.4 commands default to the **local** stack; `--remote` targets the linked
project. Each asks for the database password (dashboard → Project Settings → Database).

```powershell
New-Item -ItemType Directory -Force "$HOME\TheSystem-backups"
```

```powershell
npx supabase db dump --remote -f "$HOME\TheSystem-backups\phase1-schema.sql"
```

```powershell
npx supabase db dump --remote --data-only -f "$HOME\TheSystem-backups\phase1-data.sql"
```

```powershell
npx supabase db dump --remote --role-only -f "$HOME\TheSystem-backups\phase1-roles.sql"
```

Check the data dump really holds your history (it should print lines, not nothing):

```powershell
Select-String -Path "$HOME\TheSystem-backups\phase1-data.sql" -Pattern "xp_events" | Select-Object -First 3
```

The backups stay in your user folder, never in the project, and are never committed.

## 2. Check what the push will apply

```powershell
npx supabase migration list --remote
```

The **Remote** column must end at `20261122000900` and the **Local** column must list exactly
these 12 Phase 2 migrations beyond it:

| #   | Migration                                   |
| --- | ------------------------------------------- |
| 1   | `20261123000100_game_config_v2.sql`         |
| 2   | `20261123000200_safe_zones_schema.sql`      |
| 3   | `20261123000300_safe_zones_functions.sql`   |
| 4   | `20261124000100_penalty_zone_schema.sql`    |
| 5   | `20261124000200_penalty_zone_functions.sql` |
| 6   | `20261124000300_penalty_zone_snapshot.sql`  |
| 7   | `20261125000100_gym_schema.sql`             |
| 8   | `20261125000200_exercise_library.sql`       |
| 9   | `20261125000300_gym_legacy_backfill.sql`    |
| 10  | `20261126000100_gym_rewards_schema.sql`     |
| 11  | `20261126000200_gym_rewards_functions.sql`  |
| 12  | `20261127000100_logger_support.sql`         |

```powershell
npx supabase db push --remote --dry-run
```

It must print the same 12 and change nothing.

## 3. Push

```powershell
npx supabase db push --remote
```

Answer `y`. Each migration runs in its own transaction; if one fails, it is rolled back and the
push stops. **If it fails: do not deploy**, do not retry, and send me the full output. Your
Phase 1 app keeps working on what was applied (the Phase 1 workout payload is still accepted).

## 4. Hosted security check

Dashboard → SQL Editor → paste all of `supabase/tests/hosted_readonly_check.sql` → Run. Every
row must read **PASS** and the last one `ALL CHECKS | PASS | 14 of 14 passing`, including:

- _All 17 tables exist_, _RLS enabled on every public table_;
- _authenticated can EXECUTE exactly the 26 RPCs_, _anon can EXECUTE no RPC_;
- _Latest migration applied_ (logger support, 20261127000100);
- _Every hunter has a rules epoch_, _At most one open penalty per hunter_;
- _Exercise library seeded, every set linked to an exercise_.

It is one read-only `SELECT`. Any **FAIL**: stop and send me the row.

## 5. Deploy the frontend (same day)

Vercel builds from **thesystemsolo** (R2, as changed in 2.9). Pushing to it deploys at once, so
**never push Phase 2 commits to thesystemsolo before step 3 has succeeded**: a Phase 2 app on
a Phase 1 database cannot load your records. (If a Phase 2 build is already live before the
database push, use Vercel → Deployments → the last Phase 1 deployment → **Instant Rollback**,
then promote the Phase 2 deployment here.)

If the Phase 2 commits are not on thesystemsolo yet:

```powershell
git push solo main
```

Otherwise, in Vercel → Deployments, **Promote to Production** the deployment of the latest
commit. The environment variables do not change. Wait for _Ready_, then open the production
URL on the PC: the Log tab's Workout panel shows **Start workout** (logger v2).

## 6. Update the app on your phone

Open the installed app, close it fully, open it again (the service worker updates itself on
the second launch). Log → Workout shows **Start workout**; Quests shows **Boss Gates**.

## 7. Merge your Phase 1 exercise names

Dashboard → SQL Editor → paste `supabase/tests/hosted_custom_exercises.sql` → Run. It lists
every custom exercise your Phase 1 names became, with its set count and up to three library
candidates. For each one you want to merge: in the app, Log → Workout → tap the exercise (or
find it in the picker) → its history → **Merge into…** → pick the library exercise → the
confirmation states how many sets move → Merge. Merges write no XP and can be done any day.

## 8. Manual test

Run README §6 with a fresh test account (the Phase 2 checks span four days). The test account
lives on the hosted project; delete it afterwards in the dashboard (Authentication → Users),
which removes its data with it.

## If you need to roll back

Do not improvise a restore. Send me the error and the output of step 2 first: a failed push
leaves the last good migration applied, and the right fix depends on which one failed. The
backups from step 1 are the last resort.
