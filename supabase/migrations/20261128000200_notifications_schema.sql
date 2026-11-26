-- Phase 2.5, N2: notifications - schema (brief 2.5 section 5).
--
-- Forward-only: three new tables, one trigger. No existing row is changed.
-- Every existing hunter gets a preferences row with the config defaults; new
-- hunters get one when their hunter row is created (b13).

-- ---------------------------------------------------------------------------
-- Extensions for the Web Push dispatcher (ADR-9): pg_cron runs the dispatch
-- every minute, pg_net makes its one HTTP call to the send-push function.
-- Both ship with Supabase (hosted and the local CLI stack).
-- ---------------------------------------------------------------------------
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- ---------------------------------------------------------------------------
-- notification_prefs: one row per hunter. Not game rules, so not versioned:
-- a change applies at once (brief 2.5 section 2). Written only through
-- set_notification_prefs, which checks the morning time against the config.
-- ---------------------------------------------------------------------------
create table public.notification_prefs (
  user_id uuid primary key references auth.users (id) on delete cascade,
  penalty_warning boolean not null,
  final_hour boolean not null,
  trial_deadline boolean not null,
  daily_quest boolean not null,
  rest_over boolean not null,
  morning_time time not null,
  updated_at timestamptz not null default now(),
  constraint notification_prefs_whole_minutes check (extract(second from morning_time) = 0)
);

-- ---------------------------------------------------------------------------
-- push_subscriptions: one row per browser that allowed Web Push. Created and
-- removed through RPCs; send-push (service role) records delivery health.
-- ---------------------------------------------------------------------------
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  device_label text,
  created_at timestamptz not null default now(),
  last_success_at timestamptz,
  failure_count integer not null default 0,
  constraint push_subscriptions_endpoint_unique unique (endpoint),
  constraint push_subscriptions_endpoint_https
    check (endpoint like 'https://%' and char_length(endpoint) <= 2048),
  constraint push_subscriptions_keys_sane
    check (char_length(p256dh) between 1 and 200 and char_length(auth) between 1 and 100),
  constraint push_subscriptions_label_length
    check (device_label is null or char_length(btrim(device_label)) between 1 and 60),
  constraint push_subscriptions_failures_sane check (failure_count >= 0)
);

create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

-- ---------------------------------------------------------------------------
-- notification_log: what the dispatcher sent. Append-only; the unique key
-- makes each type fire at most once per hunter per game day (ADR-9).
-- ---------------------------------------------------------------------------
create table public.notification_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null,
  game_date date not null,
  fire_at timestamptz not null,
  sent_at timestamptz not null default now(),
  constraint notification_log_type_valid
    check (type in ('penalty_warning', 'final_hour', 'trial_deadline', 'daily_quest')),
  constraint notification_log_once_per_day unique (user_id, type, game_date)
);

create index notification_log_user_day_idx on public.notification_log (user_id, game_date);

-- ---------------------------------------------------------------------------
-- Defaults: every existing hunter now, every new hunter on creation.
-- ---------------------------------------------------------------------------
create or replace function public.notification_default_prefs(p_user uuid)
returns public.notification_prefs
language sql
stable
security definer
set search_path = public
as $$
  select p_user,
         (d ->> 'penaltyWarning')::boolean,
         (d ->> 'finalHour')::boolean,
         (d ->> 'trialDeadline')::boolean,
         (d ->> 'dailyQuest')::boolean,
         (d ->> 'restOver')::boolean,
         (public.game_config_value('notifications') ->> 'defaultMorningTime')::time,
         now()
  from (select public.game_config_value('notifications') -> 'defaults' as d) defaults;
$$;

create or replace function public.hunters_seed_notification_prefs()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.notification_prefs
  select * from public.notification_default_prefs(new.user_id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

create trigger hunters_seed_notification_prefs
  after insert on public.hunters
  for each row
  execute function public.hunters_seed_notification_prefs();

insert into public.notification_prefs
select (public.notification_default_prefs(h.user_id)).*
from public.hunters h
on conflict (user_id) do nothing;

revoke execute on function public.notification_default_prefs(uuid) from public, anon, authenticated;
revoke execute on function public.hunters_seed_notification_prefs() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- RLS: owners read their own rows; owners may delete their own subscriptions.
-- Every write goes through an RPC or the service role.
-- ---------------------------------------------------------------------------
alter table public.notification_prefs enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.notification_log enable row level security;

revoke all on public.notification_prefs from anon, authenticated;
revoke all on public.push_subscriptions from anon, authenticated;
revoke all on public.notification_log from anon, authenticated;

grant select on public.notification_prefs to authenticated;
grant select, delete on public.push_subscriptions to authenticated;
grant select on public.notification_log to authenticated;

create policy notification_prefs_select_own on public.notification_prefs
  for select to authenticated using (auth.uid() = user_id);

create policy push_subscriptions_select_own on public.push_subscriptions
  for select to authenticated using (auth.uid() = user_id);

create policy push_subscriptions_delete_own on public.push_subscriptions
  for delete to authenticated using (auth.uid() = user_id);

create policy notification_log_select_own on public.notification_log
  for select to authenticated using (auth.uid() = user_id);
