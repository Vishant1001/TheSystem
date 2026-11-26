-- End-to-end proof of the Web Push dispatcher (Phase 2.5, N2) with an
-- injected clock: dispatch_due_notifications(p_now).
--
-- FOR A LOCAL / TEST DATABASE. Creates throwaway hunters and Vault secrets
-- and ends in ROLLBACK, so nothing persists and no HTTP request is ever sent
-- (pg_net only sends what is committed to net.http_request_queue).
-- Run with: npm run db:verify. A clean run ends with "NOTIFICATIONS PASSED".

begin;

-- The test hunters' time zone (see scripts/verify-clock.mjs).
create function pg_temp.test_tz() returns text language sql stable as $tz$
  select case
    when nullif(current_setting('test.utc_offset', true), '') is null then 'Europe/Berlin'
    when current_setting('test.utc_offset')::integer = 0 then 'Etc/GMT'
    when current_setting('test.utc_offset')::integer > 0
      then 'Etc/GMT-' || current_setting('test.utc_offset')
    else 'Etc/GMT+' || abs(current_setting('test.utc_offset')::integer)::text
  end;
$tz$;

create function pg_temp.act_as(p_user uuid) returns void language sql as $f$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$f$;

-- A Standard hunter whose only core quests are p_core, started p_days_back ago.
create function pg_temp.make_hunter(p_user uuid, p_name text, p_days_back integer, p_core text[])
returns void language plpgsql as $f$
declare
  v_today date;
begin
  insert into auth.users (id, email) values (p_user, lower(p_name) || '@test.local');
  perform pg_temp.act_as(p_user);
  perform public.onboard_hunter(p_name, pg_temp.test_tz(), 1700, 1900, 120);
  v_today := public.game_today();
  update public.quests set is_core = (title = any (p_core)) where user_id = p_user;
  execute 'alter table public.quests disable trigger quests_guard_immutable';
  update public.quests set created_at = now() - interval '30 days' where user_id = p_user;
  execute 'alter table public.quests enable trigger quests_guard_immutable';
  update public.hunters
  set created_on = v_today - p_days_back, rules_from = v_today - p_days_back, last_closed_on = null
  where user_id = p_user;
  update public.hunter_target_history
  set effective_on = v_today - p_days_back, penalty_mode = 'standard'
  where user_id = p_user;
end;
$f$;

create function pg_temp.subscribe(p_user uuid) returns void language sql as $f$
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values (p_user, 'https://push.example.test/' || p_user, 'key', 'auth');
$f$;

-- An instant on the hunter's current game day, at a local wall time.
create function pg_temp.today_at(p_user uuid, p_time time) returns timestamptz language sql as $f$
  select public.wall_time_instant(public.game_today_for(p_user), p_time,
    (select timezone from public.hunters where user_id = p_user));
$f$;

create function pg_temp.queued() returns bigint language sql as $f$
  select count(*) from net.http_request_queue;
$f$;

create function pg_temp.logged(p_user uuid, p_type text) returns integer language sql as $f$
  select count(*)::integer from public.notification_log where user_id = p_user and type = p_type;
$f$;

create function pg_temp.expect_error(p_sql text, p_token text) returns void language plpgsql as $f$
declare
  v_error text;
begin
  begin
    execute p_sql;
  exception when others then
    v_error := sqlerrm;
  end;
  if v_error is null or v_error not like p_token || '%' then
    raise exception 'expected % from [%], got %', p_token, p_sql, coalesce(v_error, 'success');
  end if;
end;
$f$;

-- ===========================================================================
-- A. Not configured: without the Vault URL and secret nothing is logged or
--    queued, even with a notification due.
-- ===========================================================================
do $$
declare
  v_user uuid := 'c1000000-0000-0000-0000-000000000001';
  v_result jsonb;
  v_queued bigint := pg_temp.queued();
begin
  perform pg_temp.make_hunter(v_user, 'Unconfigured', 0, array['Study']);
  perform pg_temp.subscribe(v_user);
  v_result := public.dispatch_due_notifications(pg_temp.today_at(v_user, '23:01'));
  if v_result ->> 'skipped' is distinct from 'not configured'
     or exists (select 1 from public.notification_log) or pg_temp.queued() <> v_queued then
    raise exception 'A: an unconfigured dispatcher must do nothing: %', v_result;
  end if;
  raise notice 'A. without Vault config: nothing logged, nothing queued';
end;
$$;

select vault.create_secret('https://push.example.test/functions/v1/send-push', 'notifications_send_push_url');
select vault.create_secret('test-dispatch-secret', 'notifications_dispatch_secret');

-- ===========================================================================
-- B. The penalty warning at 23:00 (Standard): one log row, one HTTP call with
--    the batch; then at-most-once, the grace window, nothing due = no call.
-- ===========================================================================
do $$
declare
  v_a uuid := 'c1000000-0000-0000-0000-000000000001';   -- from A, Study open
  v_b uuid := 'c1000000-0000-0000-0000-000000000002';
  v_c uuid := 'c1000000-0000-0000-0000-000000000003';
  v_warn timestamptz;
  v_queued bigint;
  v_result jsonb;
  v_request record;
begin
  v_warn := pg_temp.today_at(v_a, '23:00');

  -- Nothing due three hours earlier: no log row, no HTTP call.
  v_queued := pg_temp.queued();
  v_result := public.dispatch_due_notifications(v_warn - interval '3 hours');
  if (v_result ->> 'due')::integer <> 0 or pg_temp.queued() <> v_queued then
    raise exception 'B: nothing due must mean no call: %', v_result;
  end if;

  -- One minute after the warning: due, logged, one call.
  v_result := public.dispatch_due_notifications(v_warn + interval '1 minute');
  if (v_result ->> 'due')::integer <> 1 or pg_temp.logged(v_a, 'penalty_warning') <> 1
     or pg_temp.queued() <> v_queued + 1 then
    raise exception 'B: the warning should be sent once: %', v_result;
  end if;
  select * into v_request from net.http_request_queue where id = (v_result ->> 'request_id')::bigint;
  if v_request.url <> 'https://push.example.test/functions/v1/send-push'
     or v_request.headers ->> 'Authorization' <> 'Bearer test-dispatch-secret'
     or convert_from(v_request.body, 'utf8')::jsonb #>> '{notifications,0,type}' <> 'penalty_warning'
     or convert_from(v_request.body, 'utf8')::jsonb #>> '{notifications,0,userId}' <> v_a::text then
    raise exception 'B: the call must carry the secret and the batch: %', v_request;
  end if;

  -- At-most-once: the next minute sends nothing again.
  v_result := public.dispatch_due_notifications(v_warn + interval '2 minutes');
  if (v_result ->> 'due')::integer <> 0 or pg_temp.queued() <> v_queued + 1 then
    raise exception 'B: a notification must never be sent twice: %', v_result;
  end if;

  -- Grace: a hunter first seen 9 minutes late still gets it...
  perform pg_temp.make_hunter(v_b, 'Late', 0, array['Study']);
  perform pg_temp.subscribe(v_b);
  v_result := public.dispatch_due_notifications(pg_temp.today_at(v_b, '23:09'));
  if pg_temp.logged(v_b, 'penalty_warning') <> 1 then
    raise exception 'B: 9 minutes late is inside the grace window: %', v_result;
  end if;
  -- ...11 minutes late is not.
  perform pg_temp.make_hunter(v_c, 'TooLate', 0, array['Study']);
  perform pg_temp.subscribe(v_c);
  v_result := public.dispatch_due_notifications(pg_temp.today_at(v_c, '23:11'));
  if pg_temp.logged(v_c, 'penalty_warning') <> 0 then
    raise exception 'B: 11 minutes late is past the grace window: %', v_result;
  end if;

  raise notice 'B. warning: sent once with secret and batch; never twice; 9 min late sent, 11 min skipped; nothing due = no call';
end;
$$;

-- ===========================================================================
-- C. Conditions and prefs: no subscription, warning switched off, all done,
--    the calorie quest in range, a safe day, a rest day.
-- ===========================================================================
do $$
declare
  v_nosub uuid := 'c1000000-0000-0000-0000-000000000004';
  v_off uuid := 'c1000000-0000-0000-0000-000000000005';
  v_done uuid := 'c1000000-0000-0000-0000-000000000006';
  v_kcal_in uuid := 'c1000000-0000-0000-0000-000000000007';
  v_kcal_out uuid := 'c1000000-0000-0000-0000-000000000008';
  v_safe uuid := 'c1000000-0000-0000-0000-000000000009';
  v_rest uuid := 'c1000000-0000-0000-0000-00000000000a';
  v_user uuid;
begin
  perform pg_temp.make_hunter(v_nosub, 'NoSub', 0, array['Study']);

  perform pg_temp.make_hunter(v_off, 'Off', 0, array['Study']);
  perform pg_temp.subscribe(v_off);
  perform public.set_notification_prefs(false, true, true, true, true, '08:00');

  perform pg_temp.make_hunter(v_done, 'Done', 0, array['Study']);
  perform pg_temp.subscribe(v_done);
  perform public.complete_quest((select id from public.quests where user_id = v_done and title = 'Study'), 30);

  -- The deferred calorie quest counts as done while today's calories are in range.
  perform pg_temp.make_hunter(v_kcal_in, 'KcalIn', 0, array['Calories in range']);
  perform pg_temp.subscribe(v_kcal_in);
  perform public.log_food('Dinner', 1800, 50);
  perform pg_temp.make_hunter(v_kcal_out, 'KcalOut', 0, array['Calories in range']);
  perform pg_temp.subscribe(v_kcal_out);
  perform public.log_food('Snack', 400, 10);

  perform pg_temp.make_hunter(v_safe, 'Safe', 1, array['Study']);
  perform pg_temp.subscribe(v_safe);
  insert into public.safe_periods (user_id, kind, start_on, end_on)
  values (v_safe, 'sick', public.game_today_for(v_safe), public.game_today_for(v_safe));

  perform pg_temp.make_hunter(v_rest, 'Rest', 1, array['Study']);
  perform pg_temp.subscribe(v_rest);
  update public.hunter_target_history
  set rest_days = array[extract(isodow from public.game_today_for(v_rest))::smallint]
  where user_id = v_rest;

  foreach v_user in array array[v_nosub, v_off, v_done, v_kcal_in, v_kcal_out, v_safe, v_rest] loop
    perform public.dispatch_due_notifications(pg_temp.today_at(v_user, '23:01'));
  end loop;

  if pg_temp.logged(v_nosub, 'penalty_warning') <> 0 then
    raise exception 'C: a hunter without a subscription is never dispatched';
  end if;
  if pg_temp.logged(v_off, 'penalty_warning') <> 0 then
    raise exception 'C: a switched-off warning must not be sent';
  end if;
  if pg_temp.logged(v_done, 'penalty_warning') <> 0 then
    raise exception 'C: all core quests done must mean no warning';
  end if;
  if pg_temp.logged(v_kcal_in, 'penalty_warning') <> 0 or pg_temp.logged(v_kcal_out, 'penalty_warning') <> 1 then
    raise exception 'C: calories in range count as done, out of range do not';
  end if;
  if pg_temp.logged(v_safe, 'penalty_warning') <> 0 or pg_temp.logged(v_rest, 'penalty_warning') <> 0 then
    raise exception 'C: safe and rest days never warn';
  end if;
  raise notice 'C. no subscription, switched off, all done, calories in range, safe day, rest day: no warning';
end;
$$;

-- ===========================================================================
-- D. Final hour, the trial reminder and the daily quest.
-- ===========================================================================
do $$
declare
  v_a uuid := 'c1000000-0000-0000-0000-000000000001';
  v_trial uuid := 'c1000000-0000-0000-0000-00000000000b';
  v_end timestamptz;
  v_penalty public.penalties;
  v_due jsonb;
begin
  -- Final hour: 60 minutes before the rollover that ends today.
  v_end := public.wall_time_instant(public.game_today_for(v_a) + 1, '03:00',
    (select timezone from public.hunters where user_id = v_a));
  perform public.dispatch_due_notifications(v_end - interval '59 minutes');
  if pg_temp.logged(v_a, 'final_hour') <> 1 then
    raise exception 'D: the final hour fires 60 minutes before the rollover';
  end if;

  -- A Survival Trial: its reminder fires 2 hours before the deadline.
  perform pg_temp.make_hunter(v_trial, 'Trialist', 1, array['Study']);
  perform pg_temp.subscribe(v_trial);
  perform public.close_days();
  perform public.choose_penalty('trial');
  select * into v_penalty from public.penalties where user_id = v_trial;
  if v_penalty.state <> 'trial_active' then
    raise exception 'D: expected an active trial, got %', v_penalty.state;
  end if;
  v_due := public.notifications_due_for(v_trial, v_penalty.trial_deadline - interval '119 minutes');
  if not exists (select 1 from jsonb_array_elements(v_due) i
                 where i ->> 'type' = 'trial_deadline'
                   and (i ->> 'hoursLeft')::integer = 2
                   and i ->> 'trialTitle' = (select title from public.quests where penalty_id = v_penalty.id)) then
    raise exception 'D: the trial reminder is due 2 h before the deadline with its title: %', v_due;
  end if;

  -- Daily quest at the morning time.
  perform public.dispatch_due_notifications(pg_temp.today_at(v_a, '08:01'));
  if pg_temp.logged(v_a, 'daily_quest') <> 1 then
    raise exception 'D: the daily quest arrives at 08:00';
  end if;
  raise notice 'D. final hour 60 min before the rollover, trial reminder 2 h before its deadline, daily quest at 08:00';
end;
$$;

-- ===========================================================================
-- E. Client RPCs and defaults.
-- ===========================================================================
do $$
declare
  v_a uuid := 'c1000000-0000-0000-0000-000000000001';
  v_b uuid := 'c1000000-0000-0000-0000-000000000002';
  v_new uuid := 'c1000000-0000-0000-0000-00000000000c';
  v_prefs jsonb;
  v_id uuid;
begin
  -- A new hunter gets the config defaults.
  perform pg_temp.make_hunter(v_new, 'Fresh', 0, array['Study']);
  if public.notification_prefs_json(v_new) is distinct from jsonb_build_object(
       'penaltyWarning', true, 'finalHour', true, 'trialDeadline', true, 'dailyQuest', true,
       'restOver', true, 'morningTime', public.game_config_value('notifications') ->> 'defaultMorningTime') then
    raise exception 'E: a new hunter starts with the config defaults: %', public.notification_prefs_json(v_new);
  end if;

  perform pg_temp.act_as(v_a);
  v_prefs := public.set_notification_prefs(true, false, true, true, false, '07:30');
  if v_prefs ->> 'morningTime' <> '07:30' or (v_prefs ->> 'finalHour')::boolean then
    raise exception 'E: prefs must save: %', v_prefs;
  end if;
  perform pg_temp.expect_error('select public.set_notification_prefs(true, true, true, true, true, ''02:59'')', 'INVALID_MORNING_TIME');
  perform pg_temp.expect_error('select public.set_notification_prefs(true, true, true, true, true, ''21:00'')', 'INVALID_MORNING_TIME');
  perform pg_temp.expect_error('select public.set_notification_prefs(true, null, true, true, true, ''08:00'')', 'INVALID_NOTIFICATION_PREFS');

  perform pg_temp.expect_error('select public.register_push_subscription(''http://insecure.test/x'', ''k'', ''a'')', 'INVALID_SUBSCRIPTION');
  v_id := (public.register_push_subscription('https://push.example.test/shared', 'k1', 'a1', 'Laptop') ->> 'id')::uuid;
  -- The same browser signing in as another hunter moves the subscription.
  perform pg_temp.act_as(v_b);
  -- (Called on its own: inside one expression the lookups below could run first.)
  v_prefs := public.register_push_subscription('https://push.example.test/shared', 'k2', 'a2');
  if (v_prefs ->> 'id')::uuid <> v_id
     or (select user_id from public.push_subscriptions where id = v_id) <> v_b
     or (select device_label from public.push_subscriptions where id = v_id) <> 'Laptop' then
    raise exception 'E: re-registering an endpoint moves it to the caller';
  end if;
  perform pg_temp.act_as(v_a);
  perform pg_temp.expect_error(format('select public.remove_push_subscription(%L)', v_id), 'SUBSCRIPTION_NOT_FOUND');
  perform pg_temp.act_as(v_b);
  perform public.remove_push_subscription(v_id);

  raise notice 'E. defaults on creation; prefs saved and bounded; subscriptions validated, moved, removed by owner only';
  raise notice '-------------------------------';
  raise notice 'NOTIFICATIONS PASSED';
  raise notice '-------------------------------';
end;
$$;

rollback;
