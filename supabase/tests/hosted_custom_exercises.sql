-- READ-ONLY. After the Phase 2 push (docs/phase2-go-live.md, step 7): your
-- Phase 1 exercise names that did not exactly match the library became custom
-- exercises. This lists them with how much history each holds and up to three
-- library exercises whose names contain all of its words - candidates for
-- "Merge into..." in the app (exercise history screen).
--
-- One SELECT, so it cannot change anything. Paste it into the Supabase
-- dashboard SQL editor and press Run.

with custom as (
  select e.id, e.name, e.kind, u.email,
         count(s.id) as sets,
         max(w.occurred_on) as last_logged,
         regexp_split_to_array(lower(btrim(e.name)), '[^a-z0-9]+') as words
  from public.exercises e
  join auth.users u on u.id = e.user_id
  left join public.workout_sets s on s.exercise_id = e.id
  left join public.workouts w on w.id = s.workout_id
  where e.user_id is not null and e.archived_at is null
  group by e.id, e.name, e.kind, u.email
)
select
  c.email,
  c.name as custom_exercise,
  c.kind,
  c.sets,
  c.last_logged,
  coalesce((
    select string_agg(l.name, '  |  ' order by length(l.name), l.name)
    from (
      select lib.name
      from public.exercises lib
      where lib.user_id is null
        and lib.kind = c.kind
        and not exists (
          select 1 from unnest(c.words) w
          where w <> '' and position(w in lower(lib.name)) = 0)
      order by length(lib.name), lib.name
      limit 3
    ) l
  ), '(no close library name: keep it custom, or search in the app)') as library_candidates
from custom c
order by c.email, c.sets desc, c.name;
