-- Phase 2.5, N7: the native app schedules game notifications locally (ADR-8:
-- one planner, two schedulers). It plans from exactly what the server's
-- dispatcher plans from: notification_input_for, the per-day facts of today
-- and tomorrow (penalty mode, rest/safe day, core quests counted and still
-- open, with the calories-in-range rule) and the active trial.
--
-- Pinned to the caller (C1 as amended): no user id argument, so the only
-- hunter it can ever describe is the one in the JWT. Read-only.

create or replace function public.notification_plan_input()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user uuid := public.assert_authenticated();
begin
  if not exists (select 1 from public.hunters where user_id = v_user) then
    raise exception 'HUNTER_NOT_FOUND';
  end if;
  return public.notification_input_for(v_user, now());
end;
$$;

revoke execute on function public.notification_plan_input() from public, anon;
grant execute on function public.notification_plan_input() to authenticated;
