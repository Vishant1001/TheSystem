-- Phase 2.5, N7 review: the Android app only plans while it runs, so it looks
-- further ahead than the Web Push dispatcher: notifications.nativeHorizonHours
-- (72 h). notification_plan_input() now returns today plus every game day
-- that horizon can reach (72 h -> today and the next 3).
--
-- The dispatcher is unchanged: it plans live every minute and keeps asking
-- for today and tomorrow. Both go through one builder, so the per-day facts
-- cannot drift apart.

-- The planner input for a hunter at an instant, over p_days game days from
-- the game day of that instant (clamped like game_today, C7), plus an active
-- trial. Internal (ADR-10).
create or replace function public.notification_input_days(
  p_user uuid,
  p_at timestamptz,
  p_days integer
)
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
    'days', (
      select jsonb_agg(public.notification_day_facts(p_user, v_today + offset_days)
                       order by offset_days)
      from generate_series(0, greatest(p_days, 1) - 1) as offset_days),
    'trial', coalesce(v_trial, 'null'::jsonb));
end;
$$;

revoke execute on function public.notification_input_days(uuid, timestamptz, integer)
  from public, anon, authenticated;

-- The dispatcher's input, as before: today and tomorrow.
create or replace function public.notification_input_for(p_user uuid, p_at timestamptz)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select public.notification_input_days(p_user, p_at, 2);
$$;

revoke execute on function public.notification_input_for(uuid, timestamptz)
  from public, anon, authenticated;

-- The app's input: today plus the game days the native horizon reaches.
create or replace function public.notification_plan_input()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user uuid := public.assert_authenticated();
  v_horizon_hours integer :=
    (public.game_config_value('notifications') ->> 'nativeHorizonHours')::integer;
begin
  if not exists (select 1 from public.hunters where user_id = v_user) then
    raise exception 'HUNTER_NOT_FOUND';
  end if;
  return public.notification_input_days(v_user, now(), ceil(v_horizon_hours / 24.0)::integer + 1);
end;
$$;

revoke execute on function public.notification_plan_input() from public, anon;
grant execute on function public.notification_plan_input() to authenticated;
