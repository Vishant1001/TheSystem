-- Phase 2.5, N2: notifications - the SQL planner twin, the per-hunter facts
-- it plans from, the Web Push dispatcher and the client RPCs (ADR-8/9/10).

-- ===========================================================================
-- Pure rules (internal), twins of src/game/notifications.ts. Parity:
-- supabase/tests/notification_parity.sql (generated from the same vectors).
-- ===========================================================================

-- morningTimeAllowed: HH:MM from the rollover hour up to (not including) the
-- earliest warning hour of any mode (b10).
create or replace function public.morning_time_allowed(p_text text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(p_text ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$', false)
     and split_part(p_text, ':', 1)::integer >= public.game_config_int('game_day_start_hour')
     and split_part(p_text, ':', 1)::integer < (
           select min(value::integer)
           from jsonb_each_text(public.game_config_value('penalty') -> 'warningStartHour'));
$$;

-- The instant a wall clock in p_tz shows p_time on p_day. Postgres resolves
-- DST edges exactly as the engine's wallTimeToInstant mirrors.
create or replace function public.wall_time_instant(p_day date, p_time time, p_tz text)
returns timestamptz
language sql
immutable
set search_path = public
as $$
  select (p_day + p_time) at time zone p_tz;
$$;

-- plannedNotifications. p_input / p_prefs / the result use the engine's JSON
-- shape (camelCase); fireAt is an ISO instant in UTC.
create or replace function public.planned_notifications(
  p_input jsonb,
  p_prefs jsonb,
  p_now timestamptz
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_settings jsonb := public.game_config_value('notifications');
  v_rollover integer := public.game_config_int('game_day_start_hour');
  v_warning_hours jsonb := public.game_config_value('penalty') -> 'warningStartHour';
  v_tz text := p_input ->> 'timeZone';
  v_rules_from date := (p_input ->> 'rulesFrom')::date;
  v_window_end timestamptz :=
    p_now + make_interval(hours => (v_settings ->> 'planningWindowHours')::integer);
  v_items jsonb := '[]'::jsonb;
  v_day jsonb;
  v_game_date date;
  v_end timestamptz;
  v_fire timestamptz;
  v_at_risk boolean;
  v_morning text := p_prefs ->> 'morningTime';
  v_trial jsonb := p_input -> 'trial';
begin
  for v_day in select * from jsonb_array_elements(p_input -> 'days') loop
    v_game_date := (v_day ->> 'gameDate')::date;
    v_end := public.wall_time_instant(v_game_date + 1, make_time(v_rollover, 0, 0), v_tz);
    v_at_risk := v_game_date >= v_rules_from
      and v_day ->> 'dayKind' = 'normal'
      and (v_day ->> 'coreRemaining')::integer > 0;

    if v_at_risk and (p_prefs ->> 'penaltyWarning')::boolean then
      v_fire := public.wall_time_instant(
        v_game_date, make_time((v_warning_hours ->> (v_day ->> 'mode'))::integer, 0, 0), v_tz);
      v_items := v_items || jsonb_build_array(jsonb_build_object(
        'type', 'penalty_warning', 'at', v_fire, 'gameDate', v_game_date, 'route', '/quests',
        'hoursLeft', round(extract(epoch from v_end - v_fire) / 3600)::integer,
        'trialTitle', null));
    end if;

    if v_at_risk and (p_prefs ->> 'finalHour')::boolean then
      v_fire := v_end - make_interval(
        mins => (v_settings ->> 'finalHourMinutesBeforeRollover')::integer);
      v_items := v_items || jsonb_build_array(jsonb_build_object(
        'type', 'final_hour', 'at', v_fire, 'gameDate', v_game_date, 'route', '/quests',
        'hoursLeft', null, 'trialTitle', null));
    end if;

    if (p_prefs ->> 'dailyQuest')::boolean
       and v_morning ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       and (v_day ->> 'coreTotal')::integer > 0
       and v_day ->> 'dayKind' <> 'safe' then
      v_fire := public.wall_time_instant(v_game_date, v_morning::time, v_tz);
      v_items := v_items || jsonb_build_array(jsonb_build_object(
        'type', 'daily_quest', 'at', v_fire, 'gameDate', v_game_date, 'route', '/quests',
        'hoursLeft', null, 'trialTitle', null));
    end if;
  end loop;

  if v_trial is not null and jsonb_typeof(v_trial) = 'object'
     and (p_prefs ->> 'trialDeadline')::boolean then
    v_fire := (v_trial ->> 'deadline')::timestamptz
      - make_interval(mins => (v_settings ->> 'trialWarningMinutes')::integer);
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'type', 'trial_deadline', 'at', v_fire,
      'gameDate', public.game_date_at(v_fire, v_tz, v_rollover), 'route', '/quests',
      'hoursLeft', round((v_settings ->> 'trialWarningMinutes')::numeric / 60)::integer,
      'trialTitle', v_trial ->> 'title'));
  end if;

  -- Inside (now, now + window], in fire order, ties in type order.
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'type', i ->> 'type',
             'fireAt', to_char((i ->> 'at')::timestamptz at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
             'gameDate', i ->> 'gameDate',
             'route', i ->> 'route',
             'hoursLeft', i -> 'hoursLeft',
             'trialTitle', i -> 'trialTitle')
           order by (i ->> 'at')::timestamptz,
                    array_position(array['penalty_warning', 'final_hour', 'trial_deadline', 'daily_quest'],
                                   i ->> 'type'))
    from jsonb_array_elements(v_items) i
    where (i ->> 'at')::timestamptz > p_now and (i ->> 'at')::timestamptz <= v_window_end
  ), '[]'::jsonb);
end;
$$;

-- ===========================================================================
-- Per-hunter facts (ADR-10): internal, take a user id, never client-callable.
-- ===========================================================================

-- One game day as the planner needs it. Same rules as close_days: the mode
-- and rest days in effect that day, safe periods, the core tally. One
-- difference, by design (step 2.5 N2): the deferred calorie quest counts as
-- done while today's calories are inside the range, i.e. when the day would
-- clear if it closed now - otherwise every evening would warn.
create or replace function public.notification_day_facts(p_user uuid, p_day date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_hunter public.hunters;
  v_rules record;
  v_phase2 boolean;
  v_rest boolean;
  v_safe boolean;
  v_targets record;
  v_kcal integer;
  v_kcal_ok boolean;
  v_total integer;
  v_remaining integer;
begin
  select * into v_hunter from public.hunters where user_id = p_user;
  select * into v_rules from public.effective_rules(p_user, p_day);
  v_phase2 := p_day >= v_hunter.rules_from;
  v_rest := v_phase2 and extract(isodow from p_day)::smallint = any (v_rules.rest_days);
  v_safe := v_phase2 and public.is_safe_on(p_user, p_day);

  select * into v_targets from public.effective_targets(p_user, p_day);
  select coalesce(sum(kcal), 0)::integer into v_kcal
  from public.food_entries where user_id = p_user and occurred_on = p_day;
  v_kcal_ok := v_kcal > 0 and v_kcal between v_targets.kcal_min and v_targets.kcal_max;

  select count(*),
         count(*) filter (
           where public.active_completion_id(q.id, p_day) is null
             and not (q.tracking = 'auto_kcal_range' and v_kcal_ok))
    into v_total, v_remaining
  from public.quests q
  where q.user_id = p_user
    and q.is_core
    and public.counts_toward_core_tally(
          q.is_core, q.on_rest_days, public.quest_on_board(q, p_day, v_hunter.timezone), v_rest);

  return jsonb_build_object(
    'gameDate', p_day,
    'mode', v_rules.penalty_mode,
    'dayKind', case when v_safe then 'safe' when v_rest then 'rest' else 'normal' end,
    'coreTotal', v_total,
    'coreRemaining', v_remaining);
end;
$$;

-- The planner input for a hunter at an instant: the game day of that instant
-- (clamped like game_today, C7) and the next one, plus an active trial.
create or replace function public.notification_input_for(p_user uuid, p_at timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_hunter public.hunters;
  v_today date;
  v_trial jsonb;
begin
  select * into v_hunter from public.hunters where user_id = p_user;
  if not found then
    return null;
  end if;
  v_today := greatest(
    public.game_date_at(p_at, v_hunter.timezone),
    coalesce(v_hunter.last_closed_on + 1, public.game_date_at(p_at, v_hunter.timezone)));

  select jsonb_build_object('deadline', p.trial_deadline, 'title', q.title)
    into v_trial
  from public.penalties p
  join public.quests q on q.penalty_id = p.id and q.type = 'trial'
  where p.user_id = p_user and p.state = 'trial_active' and p.trial_deadline is not null
  order by p.created_at desc
  limit 1;

  return jsonb_build_object(
    'timeZone', v_hunter.timezone,
    'rulesFrom', v_hunter.rules_from,
    'days', jsonb_build_array(
      public.notification_day_facts(p_user, v_today),
      public.notification_day_facts(p_user, v_today + 1)),
    'trial', coalesce(v_trial, 'null'::jsonb));
end;
$$;

-- A hunter's preferences in the planner's shape (config defaults if the row
-- is somehow missing).
create or replace function public.notification_prefs_json(p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'penaltyWarning', p.penalty_warning,
    'finalHour', p.final_hour,
    'trialDeadline', p.trial_deadline,
    'dailyQuest', p.daily_quest,
    'restOver', p.rest_over,
    'morningTime', to_char(p.morning_time, 'HH24:MI'))
  from (
    select * from public.notification_prefs where user_id = p_user
    union all
    select * from public.notification_default_prefs(p_user)
    where not exists (select 1 from public.notification_prefs where user_id = p_user)
  ) p;
$$;

-- What is due for one hunter at p_now: planned from p_now minus the grace
-- window, and fired at or before p_now (ADR-9: a missed minute still sends
-- within the grace, never later).
create or replace function public.notifications_due_for(p_user uuid, p_now timestamptz)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(item order by item ->> 'fireAt'), '[]'::jsonb)
  from jsonb_array_elements(public.planned_notifications(
         public.notification_input_for(
           p_user,
           p_now - make_interval(mins => (public.game_config_value('notifications') ->> 'dispatchGraceMinutes')::integer)),
         public.notification_prefs_json(p_user),
         p_now - make_interval(mins => (public.game_config_value('notifications') ->> 'dispatchGraceMinutes')::integer)
       )) item
  where (item ->> 'fireAt')::timestamptz <= p_now;
$$;

-- ===========================================================================
-- The dispatcher (ADR-9). Run every minute by pg_cron. Records each due
-- notification once in notification_log (at-most-once delivery), then makes
-- ONE pg_net call to send-push, and only when something is due. The URL and
-- the shared secret live in Vault; without them nothing is logged or sent.
-- ===========================================================================
create or replace function public.dispatch_due_notifications(p_now timestamptz default now())
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_url text;
  v_secret text;
  v_user uuid;
  v_item jsonb;
  v_logged integer;
  v_batch jsonb := '[]'::jsonb;
  v_request bigint;
begin
  select decrypted_secret into v_url
  from vault.decrypted_secrets where name = 'notifications_send_push_url';
  select decrypted_secret into v_secret
  from vault.decrypted_secrets where name = 'notifications_dispatch_secret';
  if v_url is null or v_secret is null then
    return jsonb_build_object('due', 0, 'request_id', null, 'skipped', 'not configured');
  end if;

  for v_user in select distinct user_id from public.push_subscriptions order by user_id loop
    for v_item in select * from jsonb_array_elements(public.notifications_due_for(v_user, p_now)) loop
      insert into public.notification_log (user_id, type, game_date, fire_at)
      values (v_user, v_item ->> 'type', (v_item ->> 'gameDate')::date, (v_item ->> 'fireAt')::timestamptz)
      on conflict on constraint notification_log_once_per_day do nothing;
      get diagnostics v_logged = row_count;
      if v_logged > 0 then
        v_batch := v_batch || jsonb_build_array(v_item || jsonb_build_object('userId', v_user));
      end if;
    end loop;
  end loop;

  if jsonb_array_length(v_batch) = 0 then
    return jsonb_build_object('due', 0, 'request_id', null);
  end if;

  select net.http_post(
    url := v_url,
    body := jsonb_build_object('notifications', v_batch),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_secret),
    timeout_milliseconds := 10000
  ) into v_request;

  return jsonb_build_object('due', jsonb_array_length(v_batch), 'request_id', v_request);
end;
$$;

-- ===========================================================================
-- Client RPCs.
-- ===========================================================================
create or replace function public.set_notification_prefs(
  p_penalty_warning boolean,
  p_final_hour boolean,
  p_trial_deadline boolean,
  p_daily_quest boolean,
  p_rest_over boolean,
  p_morning_time text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_user uuid := public.assert_authenticated();
begin
  if not exists (select 1 from public.hunters where user_id = v_user) then
    raise exception 'HUNTER_NOT_FOUND';
  end if;
  if p_penalty_warning is null or p_final_hour is null or p_trial_deadline is null
     or p_daily_quest is null or p_rest_over is null then
    raise exception 'INVALID_NOTIFICATION_PREFS';
  end if;
  if not public.morning_time_allowed(p_morning_time) then
    raise exception 'INVALID_MORNING_TIME';
  end if;

  insert into public.notification_prefs (
    user_id, penalty_warning, final_hour, trial_deadline, daily_quest, rest_over, morning_time
  )
  values (v_user, p_penalty_warning, p_final_hour, p_trial_deadline, p_daily_quest, p_rest_over,
          p_morning_time::time)
  on conflict (user_id) do update
    set penalty_warning = excluded.penalty_warning,
        final_hour = excluded.final_hour,
        trial_deadline = excluded.trial_deadline,
        daily_quest = excluded.daily_quest,
        rest_over = excluded.rest_over,
        morning_time = excluded.morning_time,
        updated_at = now();

  return public.notification_prefs_json(v_user);
end;
$$;

-- A browser's push subscription. An endpoint is one browser on one device,
-- so registering it again (after a key rotation, or another account signing
-- in on that browser) moves it to the caller and resets its health.
create or replace function public.register_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_device_label text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_user uuid := public.assert_authenticated();
  v_id uuid;
begin
  if not exists (select 1 from public.hunters where user_id = v_user) then
    raise exception 'HUNTER_NOT_FOUND';
  end if;
  if p_endpoint is null or p_endpoint not like 'https://%' or char_length(p_endpoint) > 2048
     or coalesce(char_length(p_p256dh), 0) not between 1 and 200
     or coalesce(char_length(p_auth), 0) not between 1 and 100
     or (p_device_label is not null and char_length(btrim(p_device_label)) not between 1 and 60) then
    raise exception 'INVALID_SUBSCRIPTION';
  end if;

  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, device_label)
  values (v_user, p_endpoint, p_p256dh, p_auth, nullif(btrim(p_device_label), ''))
  on conflict on constraint push_subscriptions_endpoint_unique do update
    set user_id = excluded.user_id,
        p256dh = excluded.p256dh,
        auth = excluded.auth,
        device_label = coalesce(excluded.device_label, push_subscriptions.device_label),
        failure_count = 0
  returning id into v_id;

  return jsonb_build_object('id', v_id);
end;
$$;

create or replace function public.remove_push_subscription(p_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_user uuid := public.assert_authenticated();
begin
  delete from public.push_subscriptions where id = p_id and user_id = v_user;
  if not found then
    raise exception 'SUBSCRIPTION_NOT_FOUND';
  end if;
  return jsonb_build_object('id', p_id, 'removed', true);
end;
$$;

-- ===========================================================================
-- Privileges (C1, ADR-10): helpers and the dispatcher are internal; three
-- client RPCs.
-- ===========================================================================
revoke execute on function public.morning_time_allowed(text) from public, anon, authenticated;
revoke execute on function public.wall_time_instant(date, time, text) from public, anon, authenticated;
revoke execute on function public.planned_notifications(jsonb, jsonb, timestamptz) from public, anon, authenticated;
revoke execute on function public.notification_day_facts(uuid, date) from public, anon, authenticated;
revoke execute on function public.notification_input_for(uuid, timestamptz) from public, anon, authenticated;
revoke execute on function public.notification_prefs_json(uuid) from public, anon, authenticated;
revoke execute on function public.notifications_due_for(uuid, timestamptz) from public, anon, authenticated;
revoke execute on function public.dispatch_due_notifications(timestamptz) from public, anon, authenticated;

revoke execute on function public.set_notification_prefs(boolean, boolean, boolean, boolean, boolean, text) from public, anon, authenticated;
revoke execute on function public.register_push_subscription(text, text, text, text) from public, anon, authenticated;
revoke execute on function public.remove_push_subscription(uuid) from public, anon, authenticated;
grant execute on function public.set_notification_prefs(boolean, boolean, boolean, boolean, boolean, text) to authenticated;
grant execute on function public.register_push_subscription(text, text, text, text) to authenticated;
grant execute on function public.remove_push_subscription(uuid) to authenticated;

-- ===========================================================================
-- The schedule (ADR-9): every minute. cron.schedule replaces a job of the
-- same name, so re-running is safe. Rollback without touching data:
--   select cron.unschedule('dispatch-due-notifications');
-- ===========================================================================
select cron.schedule(
  'dispatch-due-notifications',
  '* * * * *',
  $cron$select public.dispatch_due_notifications()$cron$
);
