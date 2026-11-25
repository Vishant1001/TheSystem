-- DEV ONLY. Step 2.9 deploy rehearsal, part 2 of 2: after
-- `npx supabase migration up` applied every Phase 2 migration to the Phase 1
-- history from rehearsal_phase2_seed.sql. Proves:
--   1. every Phase 1 row, per hunter, is byte-for-byte unchanged (Phase 1
--      columns), so XP, stat and free point totals - and so levels - are identical;
--   2. the migrations wrote no XP event, penalty, stone or safe zone;
--   3. every hunter's rules epoch is the game day after deploy (G-a);
--   4. the exercise library is seeded, every set is linked, baselines pay no XP;
--   5. the first app load after deploy closes the unclosed pre-deploy days
--      under Phase 1 rules: cleared/failed only, no penalty, no streak, no stone;
--   6. an unacknowledged Phase 1 report is still pending (G9);
--   7. the Phase 1 log_workout payload still works (G-o: push and deploy skew).
-- Then run: npm run db:verify

do $pre$
begin
  if inet_client_addr() is not null then
    raise exception 'rehearsal refused: local unix socket only';
  end if;
  if to_regclass('rehearsal.before') is null then
    raise exception 'run supabase/dev/rehearsal_phase2_seed.sql first';
  end if;
  if to_regclass('public.bosses') is null or to_regprocedure('public.exercise_summaries()') is null then
    raise exception 'apply the Phase 2 migrations first: npx supabase migration up';
  end if;
end;
$pre$;

drop table if exists rehearsal.after;
create table rehearsal.after as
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

create function pg_temp.act_as(p_user uuid) returns void language sql as $f$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$f$;

do $check$
declare
  v_a uuid := 'f2000000-0000-0000-0000-00000000000a';
  v_b uuid := 'f2000000-0000-0000-0000-00000000000b';
  v_c uuid := 'f2000000-0000-0000-0000-00000000000c';
  v_diff text;
  v_count integer;
  v_hunter record;
  v_result jsonb;
  v_totals_before text;
begin
  -- 1. Byte-for-byte, per hunter, every Phase 1 table.
  select string_agg(b.user_id::text, ', ') into v_diff
  from (select * from rehearsal.before except select * from rehearsal.after) b;
  if v_diff is not null or (select count(*) from rehearsal.after) <> (select count(*) from rehearsal.before) then
    raise exception 'REHEARSAL FAILED: Phase 1 data changed for hunters %', v_diff;
  end if;
  raise notice '1. Phase 1 rows unchanged for % hunters (XP, stats, free points, levels identical)',
    (select count(*) from rehearsal.before);

  -- 2. Nothing new from the migrations themselves.
  if exists (select 1 from public.penalties) or exists (select 1 from public.redemption_stone_events)
     or exists (select 1 from public.safe_periods) or exists (select 1 from public.bosses) then
    raise exception 'REHEARSAL FAILED: a migration created penalties, stones, safe zones or bosses';
  end if;
  raise notice '2. no XP event, penalty, stone, safe zone or boss written by the migrations';

  -- 3. The rules epoch.
  for v_hunter in select * from public.hunters loop
    if v_hunter.rules_from <> public.game_today_for(v_hunter.user_id) + 1 then
      raise exception 'REHEARSAL FAILED: % rules_from % is not the game day after deploy',
        v_hunter.hunter_name, v_hunter.rules_from;
    end if;
  end loop;
  raise notice '3. every rules epoch is the game day after deploy';

  -- 4. Library, links, baselines.
  select count(*) into v_count from public.exercises where user_id is null;
  if v_count = 0 or exists (select 1 from public.workout_sets where exercise_id is null) then
    raise exception 'REHEARSAL FAILED: library missing (%) or unlinked sets', v_count;
  end if;
  if exists (select 1 from public.personal_records where not baseline or xp_event_id is not null) then
    raise exception 'REHEARSAL FAILED: a backfilled record is not an unpaid baseline';
  end if;
  if (select count(*) from public.exercises where user_id is not null and name = 'Bench') <> 3 then
    raise exception 'REHEARSAL FAILED: each hunter should own one custom "Bench"';
  end if;
  raise notice '4. % library exercises, every set linked, % baselines with no XP, 3 custom "Bench"',
    v_count, (select count(*) from public.personal_records);

  -- 5. First app load after deploy for hunter C: eight pre-deploy days close
  --    under Phase 1 rules.
  perform pg_temp.act_as(v_c);
  perform public.close_days();
  if (select count(*) from public.daily_logs where user_id = v_c) <> 8
     or exists (select 1 from public.daily_logs where user_id = v_c and status not in ('cleared', 'failed'))
     or exists (select 1 from public.daily_logs where user_id = v_c and streak <> 0) then
    raise exception 'REHEARSAL FAILED: C''s pre-deploy days did not close under Phase 1 rules: %',
      (select string_agg(log_date || ' ' || status || ' streak ' || streak, '; ' order by log_date)
       from public.daily_logs where user_id = v_c);
  end if;
  if (select count(*) from public.daily_logs where user_id = v_c and status = 'failed') <> 3
     or exists (select 1 from public.penalties)
     or exists (select 1 from public.redemption_stone_events) then
    raise exception 'REHEARSAL FAILED: a pre-deploy failed day created a penalty or a stone';
  end if;
  raise notice '5. C: 8 pre-deploy days closed (5 cleared, 3 failed), no penalty, no streak, no stone';

  -- 6. B's Phase 1 report is still waiting.
  perform pg_temp.act_as(v_b);
  if jsonb_array_length(public.pending_report() -> 'days') = 0 then
    raise exception 'REHEARSAL FAILED: B''s unacknowledged report vanished';
  end if;
  raise notice '6. B: unacknowledged Phase 1 report still pending (% days)',
    jsonb_array_length(public.pending_report() -> 'days');

  -- 7. A Phase 1 client (deployed app not yet updated) can still log.
  perform pg_temp.act_as(v_a);
  select totals into v_totals_before from rehearsal.after where user_id = v_a;
  v_result := public.log_workout('Old client', null,
    '[{"exercise_name":"Bench","reps":8,"weight_kg":55}]'::jsonb);
  if exists (select 1 from public.workout_sets
             where workout_id = (v_result ->> 'workout_id')::uuid and exercise_id is null) then
    raise exception 'REHEARSAL FAILED: a Phase 1 payload set was not linked';
  end if;
  raise notice '7. A: Phase 1 log_workout payload accepted and linked (set XP %, records %)',
    coalesce(v_result -> 'workout_award' ->> 'xp', '0'), jsonb_array_length(v_result -> 'records');

  raise notice '----------------------------------------';
  raise notice 'PHASE 2 DEPLOY REHEARSAL PASSED';
  raise notice '----------------------------------------';
end;
$check$;
