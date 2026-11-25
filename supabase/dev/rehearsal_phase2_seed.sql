-- DEV ONLY. Step 2.9 deploy rehearsal, part 1 of 2: Phase 1 history.
--
-- Run on a local database built only up to the LAST PHASE 1 migration, i.e.
-- the state the hosted project is in today:
--
--   npx supabase db reset --version 20261122000900
--   npm run db:sql -- supabase/dev/rehearsal_phase2_seed.sql
--   npx supabase migration up
--   npm run db:sql -- supabase/dev/rehearsal_phase2_check.sql
--   npm run db:verify
--
-- Three hunters live eight days the Phase 1 way, using only Phase 1 RPCs and
-- helpers: food, workouts with Phase 1 set names (library-like, custom, mixed
-- case), Study, an undo (a reversal event), an allocation, day closes and
-- reports. Hunter C never closes a day, so eight of its days are still
-- unclosed when Phase 2 is deployed - the G-a case. Everything a
-- Phase 2 migration must not change is fingerprinted, per hunter and on
-- Phase 1 columns only, into a local `rehearsal` schema.

do $guard$
begin
  if inet_client_addr() is not null then
    raise exception 'rehearsal refused: local unix socket only (npm run db:sql)';
  end if;
  if md5(coalesce(current_setting('app.settings.jwt_secret', true), ''))
       <> '2a60121f68a3f2b1fb7de7040cb89646' then
    raise exception 'rehearsal refused: this is not the local Supabase stack';
  end if;
  if to_regclass('public.penalties') is not null or to_regclass('public.exercises') is not null then
    raise exception 'rehearsal refused: Phase 2 is already applied. Reset first: npx supabase db reset --version 20261122000900';
  end if;
end;
$guard$;

insert into auth.users (id, email)
values
  ('f2000000-0000-0000-0000-00000000000a', 'rehearsal-a@test.local'),
  ('f2000000-0000-0000-0000-00000000000b', 'rehearsal-b@test.local'),
  ('f2000000-0000-0000-0000-00000000000c', 'rehearsal-c@test.local');

create function pg_temp.act_as(p_user uuid) returns void language sql as $f$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$f$;

-- One hunter's Phase 1 life: onboard, wind back 8 days, then live the days
-- in p_lived fully, p_food_only partially, and close (or not) like the app.
create function pg_temp.live(
  p_user uuid, p_name text, p_tz text, p_lived integer[], p_food_only integer[],
  p_close boolean, p_ack boolean
) returns void language plpgsql as $f$
declare
  v_today date;
  v_day date;
  v_offset integer;
  v_study public.quests;
  v_workout uuid;
begin
  perform pg_temp.act_as(p_user);
  perform public.onboard_hunter(p_name, p_tz, 1700, 1900, 120);
  v_today := public.game_today();

  update public.hunters set created_on = v_today - 8, last_closed_on = null where user_id = p_user;
  update public.hunter_target_history set effective_on = v_today - 8 where user_id = p_user;
  execute 'alter table public.quests disable trigger quests_guard_immutable';
  update public.quests set created_at = now() - interval '10 days' where user_id = p_user;
  execute 'alter table public.quests enable trigger quests_guard_immutable';
  select * into v_study from public.quests where user_id = p_user and title = 'Study';

  foreach v_offset in array p_lived loop
    v_day := v_today - v_offset;
    insert into public.food_entries (user_id, occurred_on, name, kcal, protein_g)
    values (p_user, v_day, 'Oats', 900, 70), (p_user, v_day, 'Chicken', 900, 60);
    insert into public.workouts (user_id, occurred_on, title)
    values (p_user, v_day, 'Phase 1 session') returning id into v_workout;
    -- Phase 1 sets: names the library knows, one it does not, mixed case.
    insert into public.workout_sets (user_id, workout_id, exercise_name, set_index, reps, weight_kg)
    values
      (p_user, v_workout, 'barbell squat', 1, 5, 60 + v_offset),
      (p_user, v_workout, 'Bench', 2, 8, 50),
      (p_user, v_workout, 'Pushups', 3, 15, null);
    perform public.evaluate_auto_workout(p_user, v_day);
    perform public.evaluate_auto_protein(p_user, v_day);
    perform public.award_quest_completion(p_user, v_study, v_day, 30);
  end loop;

  foreach v_offset in array p_food_only loop
    v_day := v_today - v_offset;
    insert into public.food_entries (user_id, occurred_on, name, kcal, protein_g)
    values (p_user, v_day, 'Snack', 400, 20);
    perform public.evaluate_auto_protein(p_user, v_day);
  end loop;

  if p_close then
    perform public.close_days();
    if p_ack then
      perform public.acknowledge_report();
    end if;
  end if;
end;
$f$;

do $seed$
declare
  v_a uuid := 'f2000000-0000-0000-0000-00000000000a';
  v_b uuid := 'f2000000-0000-0000-0000-00000000000b';
  v_c uuid := 'f2000000-0000-0000-0000-00000000000c';
  v_completion jsonb;
begin
  -- A: a good week with one miss, closed and acknowledged, active today.
  perform pg_temp.live(v_a, 'Rehearsal A', 'Europe/Berlin', array[8,7,6,5,4,3,1], array[2], true, true);
  perform pg_temp.act_as(v_a);
  v_completion := public.complete_quest(
    (select id from public.quests where user_id = v_a and title = 'Study'), 30);
  perform public.undo_completion((v_completion ->> 'completion_id')::uuid);
  perform public.complete_quest((select id from public.quests where user_id = v_a and title = 'Study'), 30);
  perform public.log_workout('Today', null,
    '[{"exercise_name":"Barbell Squat","reps":5,"weight_kg":70},{"exercise_name":"Bench","reps":8,"weight_kg":52.5}]'::jsonb);
  perform public.allocate_points('STR', 1);

  -- B: another timezone, closed but the report never acknowledged (G9).
  perform pg_temp.live(v_b, 'Rehearsal B', 'America/New_York', array[8,6,4,2], array[7,5], true, false);

  -- C: lived the week but never opened the app since: all eight days are
  -- unclosed when Phase 2 is deployed (G-a).
  perform pg_temp.live(v_c, 'Rehearsal C', 'Asia/Tokyo', array[8,7,6,5,3], array[2], false, false);
end;
$seed$;

-- ---------------------------------------------------------------------------
-- Fingerprints, per hunter, Phase 1 columns only.
-- ---------------------------------------------------------------------------
drop schema if exists rehearsal cascade;
create schema rehearsal;

create table rehearsal.before as
select h.user_id,
  (select md5(coalesce(string_agg(concat_ws(',', x.id, x.occurred_on, x.created_at, x.source_type,
      x.source_id, x.category, x.xp, x.str_xp, x.agi_xp, x.vit_xp, x.int_xp, x.sense_xp,
      x.free_points, x.capped, x.reverses_event_id), '|' order by x.id), ''))
   from public.xp_events x where x.user_id = h.user_id) as xp_events,
  (select concat_ws(',', count(*), sum(xp), sum(str_xp), sum(agi_xp), sum(vit_xp), sum(int_xp),
      sum(sense_xp), sum(free_points))
   from public.xp_events x where x.user_id = h.user_id) as totals,
  (select md5(coalesce(string_agg(concat_ws(',', d.log_date, d.status, d.core_total, d.core_done,
      d.closed_at, d.acknowledged_at), '|' order by d.log_date), ''))
   from public.daily_logs d where d.user_id = h.user_id) as daily_logs,
  (select md5(coalesce(string_agg(concat_ws(',', c.id, c.quest_id, c.occurred_on, c.value,
      c.completed_at, c.reversed_at), '|' order by c.id), ''))
   from public.quest_completions c where c.user_id = h.user_id) as completions,
  (select md5(coalesce(string_agg(concat_ws(',', q.id, q.title, q.type, q.category, q.tracking,
      q.goal_type, q.target_value, q.unit, q.stat_tags, q.difficulty, q.is_core, q.schedule_days,
      q.due_on, q.sort_order, q.archived_at, q.created_at), '|' order by q.id), ''))
   from public.quests q where q.user_id = h.user_id) as quests,
  (select md5(coalesce(string_agg(concat_ws(',', f.id, f.occurred_on, f.name, f.kcal, f.protein_g,
      f.created_at), '|' order by f.id), ''))
   from public.food_entries f where f.user_id = h.user_id) as food,
  (select md5(coalesce(string_agg(concat_ws(',', w.id, w.occurred_on, w.title, w.notes,
      w.created_at), '|' order by w.id), ''))
   from public.workouts w where w.user_id = h.user_id) as workouts,
  (select md5(coalesce(string_agg(concat_ws(',', s.id, s.workout_id, s.exercise_name, s.set_index,
      s.reps, s.weight_kg), '|' order by s.id), ''))
   from public.workout_sets s where s.user_id = h.user_id) as sets,
  (select md5(coalesce(string_agg(concat_ws(',', a.id, a.stat, a.points, a.created_at),
      '|' order by a.id), ''))
   from public.stat_allocations a where a.user_id = h.user_id) as allocations,
  md5(concat_ws(',', h.hunter_name, h.timezone, h.kcal_min, h.kcal_max, h.protein_target_g,
      h.created_on, h.last_closed_on, h.created_at)) as hunter,
  (select md5(coalesce(string_agg(concat_ws(',', t.effective_on, t.kcal_min, t.kcal_max,
      t.protein_target_g, t.created_at), '|' order by t.effective_on), ''))
   from public.hunter_target_history t where t.user_id = h.user_id) as targets,
  h.last_closed_on
from public.hunters h;

do $$
begin
  raise notice 'Phase 1 history seeded for % hunters (% XP events). Now: npx supabase migration up',
    (select count(*) from rehearsal.before),
    (select count(*) from public.xp_events);
end;
$$;
