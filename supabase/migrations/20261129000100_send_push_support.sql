-- Phase 2.5, N3: what the send-push Edge Function writes back after a batch.
--
-- Internal: the function calls it with the service role key. Not callable by
-- anon or authenticated (privilege catalog check in rls_proof.sql).

create or replace function public.record_push_results(
  p_succeeded uuid[],
  p_failed uuid[],
  p_gone uuid[]
)
returns void
language sql
volatile
security definer
set search_path = public
as $$
  -- 404/410: the browser dropped the subscription; it will never work again.
  delete from public.push_subscriptions where id = any (coalesce(p_gone, '{}'));
  update public.push_subscriptions
  set last_success_at = now(), failure_count = 0
  where id = any (coalesce(p_succeeded, '{}'));
  update public.push_subscriptions
  set failure_count = failure_count + 1
  where id = any (coalesce(p_failed, '{}'));
$$;

revoke execute on function public.record_push_results(uuid[], uuid[], uuid[])
  from public, anon, authenticated;
grant execute on function public.record_push_results(uuid[], uuid[], uuid[]) to service_role;

-- ---------------------------------------------------------------------------
-- Push TTL per type (N3 review): a push service may hold a message while the
-- browser is offline, but never past the moment it stops being true.
--   penalty_warning, final_hour: until that game day's rollover
--   trial_deadline:              until the trial deadline
--   daily_quest:                 the cap
-- All capped at notifications.pushTtlMinutes. Zero or less = do not send.
-- ---------------------------------------------------------------------------
create or replace function public.notification_ttl_seconds(
  p_item jsonb,
  p_input jsonb,
  p_now timestamptz
)
returns integer
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_cap integer := (public.game_config_value('notifications') ->> 'pushTtlMinutes')::integer * 60;
  v_until timestamptz;
begin
  case p_item ->> 'type'
    when 'penalty_warning', 'final_hour' then
      v_until := public.wall_time_instant(
        (p_item ->> 'gameDate')::date + 1,
        make_time(public.game_config_int('game_day_start_hour'), 0, 0),
        p_input ->> 'timeZone');
    when 'trial_deadline' then
      v_until := (p_input -> 'trial' ->> 'deadline')::timestamptz;
      if v_until is null then
        return 0;
      end if;
    else
      return v_cap;
  end case;
  return least(v_cap, floor(extract(epoch from v_until - p_now))::integer);
end;
$$;

revoke execute on function public.notification_ttl_seconds(jsonb, jsonb, timestamptz)
  from public, anon, authenticated;

-- notifications_due_for now carries each item's TTL and drops any whose
-- truth has already ended: those are never logged and never sent.
create or replace function public.notifications_due_for(p_user uuid, p_now timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_from timestamptz := p_now - make_interval(
    mins => (public.game_config_value('notifications') ->> 'dispatchGraceMinutes')::integer);
  v_input jsonb := public.notification_input_for(p_user, v_from);
begin
  if v_input is null then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(due.item || jsonb_build_object('ttlSeconds', due.ttl) order by due.item ->> 'fireAt')
    from (
      select item, public.notification_ttl_seconds(item, v_input, p_now) as ttl
      from jsonb_array_elements(public.planned_notifications(
             v_input, public.notification_prefs_json(p_user), v_from)) item
      where (item ->> 'fireAt')::timestamptz <= p_now
    ) due
    where due.ttl > 0
  ), '[]'::jsonb);
end;
$$;

revoke execute on function public.notifications_due_for(uuid, timestamptz)
  from public, anon, authenticated;
