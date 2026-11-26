-- GENERATED FILE - DO NOT EDIT BY HAND.
-- Source: src/game/game-config.json (+ src/game/testdata/game-date-vectors.json)
-- Regenerate: npm run gen:sql

-- Notification planner parity (ADR-8). Generated from
-- src/game/testdata/notification-vectors.json, the same file
-- notifications.test.ts runs against the engine.

do $$
declare
  v_count integer := 0;
  v_actual jsonb;
begin
  -- standard day, core quests open, at noon: warning 23:00 (4 h), final hour 02:00, tomorrow's daily quest
  v_count := v_count + 1;
  v_actual := public.planned_notifications('{"timeZone":"Europe/Berlin","rulesFrom":"2026-11-01","days":[{"gameDate":"2026-11-24","mode":"standard","dayKind":"normal","coreTotal":4,"coreRemaining":2},{"gameDate":"2026-11-25","mode":"standard","dayKind":"normal","coreTotal":4,"coreRemaining":4}],"trial":null}'::jsonb,
    '{"penaltyWarning":true,"finalHour":true,"trialDeadline":true,"dailyQuest":true,"morningTime":"08:00"}'::jsonb, timestamptz '2026-11-24T11:00:00Z');
  if v_actual is distinct from '[{"type":"penalty_warning","fireAt":"2026-11-24T22:00:00Z","gameDate":"2026-11-24","route":"/quests","hoursLeft":4,"trialTitle":null},{"type":"final_hour","fireAt":"2026-11-25T01:00:00Z","gameDate":"2026-11-24","route":"/quests","hoursLeft":null,"trialTitle":null},{"type":"daily_quest","fireAt":"2026-11-25T07:00:00Z","gameDate":"2026-11-25","route":"/quests","hoursLeft":null,"trialTitle":null}]'::jsonb then
    raise exception 'planned_notifications mismatch (%): got %', 'standard day, core quests open, at noon: warning 23:00 (4 h), final hour 02:00, tomorrow''s daily quest', v_actual;
  end if;

  -- everything done today: no warning and no final hour
  v_count := v_count + 1;
  v_actual := public.planned_notifications('{"timeZone":"Europe/Berlin","rulesFrom":"2026-11-01","days":[{"gameDate":"2026-11-24","mode":"standard","dayKind":"normal","coreTotal":4,"coreRemaining":0},{"gameDate":"2026-11-25","mode":"standard","dayKind":"normal","coreTotal":4,"coreRemaining":4}],"trial":null}'::jsonb,
    '{"penaltyWarning":true,"finalHour":true,"trialDeadline":true,"dailyQuest":true,"morningTime":"08:00"}'::jsonb, timestamptz '2026-11-24T11:00:00Z');
  if v_actual is distinct from '[{"type":"daily_quest","fireAt":"2026-11-25T07:00:00Z","gameDate":"2026-11-25","route":"/quests","hoursLeft":null,"trialTitle":null}]'::jsonb then
    raise exception 'planned_notifications mismatch (%): got %', 'everything done today: no warning and no final hour', v_actual;
  end if;

  -- lenient: the warning comes at 21:00 with 6 hours left
  v_count := v_count + 1;
  v_actual := public.planned_notifications('{"timeZone":"Europe/Berlin","rulesFrom":"2026-11-01","days":[{"gameDate":"2026-11-24","mode":"lenient","dayKind":"normal","coreTotal":4,"coreRemaining":1},{"gameDate":"2026-11-25","mode":"lenient","dayKind":"normal","coreTotal":4,"coreRemaining":4}],"trial":null}'::jsonb,
    '{"penaltyWarning":true,"finalHour":true,"trialDeadline":true,"dailyQuest":true,"morningTime":"08:00"}'::jsonb, timestamptz '2026-11-24T11:00:00Z');
  if v_actual is distinct from '[{"type":"penalty_warning","fireAt":"2026-11-24T20:00:00Z","gameDate":"2026-11-24","route":"/quests","hoursLeft":6,"trialTitle":null},{"type":"final_hour","fireAt":"2026-11-25T01:00:00Z","gameDate":"2026-11-24","route":"/quests","hoursLeft":null,"trialTitle":null},{"type":"daily_quest","fireAt":"2026-11-25T07:00:00Z","gameDate":"2026-11-25","route":"/quests","hoursLeft":null,"trialTitle":null}]'::jsonb then
    raise exception 'planned_notifications mismatch (%): got %', 'lenient: the warning comes at 21:00 with 6 hours left', v_actual;
  end if;

  -- a rest day never warns, even with core quests open
  v_count := v_count + 1;
  v_actual := public.planned_notifications('{"timeZone":"Europe/Berlin","rulesFrom":"2026-11-01","days":[{"gameDate":"2026-11-24","mode":"standard","dayKind":"rest","coreTotal":1,"coreRemaining":1},{"gameDate":"2026-11-25","mode":"standard","dayKind":"normal","coreTotal":4,"coreRemaining":4}],"trial":null}'::jsonb,
    '{"penaltyWarning":true,"finalHour":true,"trialDeadline":true,"dailyQuest":true,"morningTime":"08:00"}'::jsonb, timestamptz '2026-11-24T11:00:00Z');
  if v_actual is distinct from '[{"type":"daily_quest","fireAt":"2026-11-25T07:00:00Z","gameDate":"2026-11-25","route":"/quests","hoursLeft":null,"trialTitle":null}]'::jsonb then
    raise exception 'planned_notifications mismatch (%): got %', 'a rest day never warns, even with core quests open', v_actual;
  end if;

  -- safe today and tomorrow: no warning, no final hour, no daily quest
  v_count := v_count + 1;
  v_actual := public.planned_notifications('{"timeZone":"Europe/Berlin","rulesFrom":"2026-11-01","days":[{"gameDate":"2026-11-24","mode":"standard","dayKind":"safe","coreTotal":4,"coreRemaining":3},{"gameDate":"2026-11-25","mode":"standard","dayKind":"safe","coreTotal":4,"coreRemaining":4}],"trial":null}'::jsonb,
    '{"penaltyWarning":true,"finalHour":true,"trialDeadline":true,"dailyQuest":true,"morningTime":"08:00"}'::jsonb, timestamptz '2026-11-24T11:00:00Z');
  if v_actual is distinct from '[]'::jsonb then
    raise exception 'planned_notifications mismatch (%): got %', 'safe today and tomorrow: no warning, no final hour, no daily quest', v_actual;
  end if;

  -- mode change effective tomorrow: tonight's final hour, then tomorrow's lenient warning at 21:00
  v_count := v_count + 1;
  v_actual := public.planned_notifications('{"timeZone":"Europe/Berlin","rulesFrom":"2026-11-01","days":[{"gameDate":"2026-11-24","mode":"standard","dayKind":"normal","coreTotal":4,"coreRemaining":1},{"gameDate":"2026-11-25","mode":"lenient","dayKind":"normal","coreTotal":4,"coreRemaining":4}],"trial":null}'::jsonb,
    '{"penaltyWarning":true,"finalHour":true,"trialDeadline":true,"dailyQuest":true,"morningTime":"08:00"}'::jsonb, timestamptz '2026-11-24T22:30:00Z');
  if v_actual is distinct from '[{"type":"final_hour","fireAt":"2026-11-25T01:00:00Z","gameDate":"2026-11-24","route":"/quests","hoursLeft":null,"trialTitle":null},{"type":"daily_quest","fireAt":"2026-11-25T07:00:00Z","gameDate":"2026-11-25","route":"/quests","hoursLeft":null,"trialTitle":null},{"type":"penalty_warning","fireAt":"2026-11-25T20:00:00Z","gameDate":"2026-11-25","route":"/quests","hoursLeft":6,"trialTitle":null}]'::jsonb then
    raise exception 'planned_notifications mismatch (%): got %', 'mode change effective tomorrow: tonight''s final hour, then tomorrow''s lenient warning at 21:00', v_actual;
  end if;

  -- mode change effective tomorrow, seen at noon: today keeps its standard warning at 23:00, not tomorrow's 21:00
  v_count := v_count + 1;
  v_actual := public.planned_notifications('{"timeZone":"Europe/Berlin","rulesFrom":"2026-11-01","days":[{"gameDate":"2026-11-24","mode":"standard","dayKind":"normal","coreTotal":4,"coreRemaining":1},{"gameDate":"2026-11-25","mode":"lenient","dayKind":"normal","coreTotal":4,"coreRemaining":4}],"trial":null}'::jsonb,
    '{"penaltyWarning":true,"finalHour":true,"trialDeadline":true,"dailyQuest":true,"morningTime":"08:00"}'::jsonb, timestamptz '2026-11-24T11:00:00Z');
  if v_actual is distinct from '[{"type":"penalty_warning","fireAt":"2026-11-24T22:00:00Z","gameDate":"2026-11-24","route":"/quests","hoursLeft":4,"trialTitle":null},{"type":"final_hour","fireAt":"2026-11-25T01:00:00Z","gameDate":"2026-11-24","route":"/quests","hoursLeft":null,"trialTitle":null},{"type":"daily_quest","fireAt":"2026-11-25T07:00:00Z","gameDate":"2026-11-25","route":"/quests","hoursLeft":null,"trialTitle":null}]'::jsonb then
    raise exception 'planned_notifications mismatch (%): got %', 'mode change effective tomorrow, seen at noon: today keeps its standard warning at 23:00, not tomorrow''s 21:00', v_actual;
  end if;

  -- spring-forward night (Berlin 2026-03-29): 3 hours of warning, final hour 60 min before the rollover
  v_count := v_count + 1;
  v_actual := public.planned_notifications('{"timeZone":"Europe/Berlin","rulesFrom":"2026-03-01","days":[{"gameDate":"2026-03-28","mode":"standard","dayKind":"normal","coreTotal":4,"coreRemaining":1},{"gameDate":"2026-03-29","mode":"standard","dayKind":"normal","coreTotal":4,"coreRemaining":4}],"trial":null}'::jsonb,
    '{"penaltyWarning":true,"finalHour":true,"trialDeadline":true,"dailyQuest":true,"morningTime":"08:00"}'::jsonb, timestamptz '2026-03-28T11:00:00Z');
  if v_actual is distinct from '[{"type":"penalty_warning","fireAt":"2026-03-28T22:00:00Z","gameDate":"2026-03-28","route":"/quests","hoursLeft":3,"trialTitle":null},{"type":"final_hour","fireAt":"2026-03-29T00:00:00Z","gameDate":"2026-03-28","route":"/quests","hoursLeft":null,"trialTitle":null},{"type":"daily_quest","fireAt":"2026-03-29T06:00:00Z","gameDate":"2026-03-29","route":"/quests","hoursLeft":null,"trialTitle":null}]'::jsonb then
    raise exception 'planned_notifications mismatch (%): got %', 'spring-forward night (Berlin 2026-03-29): 3 hours of warning, final hour 60 min before the rollover', v_actual;
  end if;

  -- fall-back night (Berlin 2026-10-25): 5 hours of warning, final hour after the repeated 02:00
  v_count := v_count + 1;
  v_actual := public.planned_notifications('{"timeZone":"Europe/Berlin","rulesFrom":"2026-10-01","days":[{"gameDate":"2026-10-24","mode":"standard","dayKind":"normal","coreTotal":4,"coreRemaining":2},{"gameDate":"2026-10-25","mode":"standard","dayKind":"normal","coreTotal":4,"coreRemaining":4}],"trial":null}'::jsonb,
    '{"penaltyWarning":true,"finalHour":true,"trialDeadline":true,"dailyQuest":true,"morningTime":"08:00"}'::jsonb, timestamptz '2026-10-24T10:00:00Z');
  if v_actual is distinct from '[{"type":"penalty_warning","fireAt":"2026-10-24T21:00:00Z","gameDate":"2026-10-24","route":"/quests","hoursLeft":5,"trialTitle":null},{"type":"final_hour","fireAt":"2026-10-25T01:00:00Z","gameDate":"2026-10-24","route":"/quests","hoursLeft":null,"trialTitle":null},{"type":"daily_quest","fireAt":"2026-10-25T07:00:00Z","gameDate":"2026-10-25","route":"/quests","hoursLeft":null,"trialTitle":null}]'::jsonb then
    raise exception 'planned_notifications mismatch (%): got %', 'fall-back night (Berlin 2026-10-25): 5 hours of warning, final hour after the repeated 02:00', v_actual;
  end if;

  -- 02:30, after midnight but before the rollover: tonight's alerts have passed, tomorrow's are planned
  v_count := v_count + 1;
  v_actual := public.planned_notifications('{"timeZone":"Europe/Berlin","rulesFrom":"2026-11-01","days":[{"gameDate":"2026-11-24","mode":"standard","dayKind":"normal","coreTotal":4,"coreRemaining":2},{"gameDate":"2026-11-25","mode":"standard","dayKind":"normal","coreTotal":4,"coreRemaining":4}],"trial":null}'::jsonb,
    '{"penaltyWarning":true,"finalHour":true,"trialDeadline":true,"dailyQuest":true,"morningTime":"08:00"}'::jsonb, timestamptz '2026-11-25T01:30:00Z');
  if v_actual is distinct from '[{"type":"daily_quest","fireAt":"2026-11-25T07:00:00Z","gameDate":"2026-11-25","route":"/quests","hoursLeft":null,"trialTitle":null},{"type":"penalty_warning","fireAt":"2026-11-25T22:00:00Z","gameDate":"2026-11-25","route":"/quests","hoursLeft":4,"trialTitle":null},{"type":"final_hour","fireAt":"2026-11-26T01:00:00Z","gameDate":"2026-11-25","route":"/quests","hoursLeft":null,"trialTitle":null}]'::jsonb then
    raise exception 'planned_notifications mismatch (%): got %', '02:30, after midnight but before the rollover: tonight''s alerts have passed, tomorrow''s are planned', v_actual;
  end if;

  -- exactly at the 03:00 rollover: the new game day's daily quest, warning and final hour
  v_count := v_count + 1;
  v_actual := public.planned_notifications('{"timeZone":"Europe/Berlin","rulesFrom":"2026-11-01","days":[{"gameDate":"2026-11-25","mode":"standard","dayKind":"normal","coreTotal":4,"coreRemaining":4},{"gameDate":"2026-11-26","mode":"standard","dayKind":"normal","coreTotal":4,"coreRemaining":4}],"trial":null}'::jsonb,
    '{"penaltyWarning":true,"finalHour":true,"trialDeadline":true,"dailyQuest":true,"morningTime":"08:00"}'::jsonb, timestamptz '2026-11-25T02:00:00Z');
  if v_actual is distinct from '[{"type":"daily_quest","fireAt":"2026-11-25T07:00:00Z","gameDate":"2026-11-25","route":"/quests","hoursLeft":null,"trialTitle":null},{"type":"penalty_warning","fireAt":"2026-11-25T22:00:00Z","gameDate":"2026-11-25","route":"/quests","hoursLeft":4,"trialTitle":null},{"type":"final_hour","fireAt":"2026-11-26T01:00:00Z","gameDate":"2026-11-25","route":"/quests","hoursLeft":null,"trialTitle":null}]'::jsonb then
    raise exception 'planned_notifications mismatch (%): got %', 'exactly at the 03:00 rollover: the new game day''s daily quest, warning and final hour', v_actual;
  end if;

  -- trial deadline after the rollover: its reminder belongs to the next game day
  v_count := v_count + 1;
  v_actual := public.planned_notifications('{"timeZone":"Europe/Berlin","rulesFrom":"2026-11-01","days":[{"gameDate":"2026-11-24","mode":"standard","dayKind":"normal","coreTotal":4,"coreRemaining":0},{"gameDate":"2026-11-25","mode":"standard","dayKind":"normal","coreTotal":4,"coreRemaining":4}],"trial":{"deadline":"2026-11-25T04:00:00Z","title":"Survival circuit"}}'::jsonb,
    '{"penaltyWarning":true,"finalHour":true,"trialDeadline":true,"dailyQuest":true,"morningTime":"08:00"}'::jsonb, timestamptz '2026-11-24T20:00:00Z');
  if v_actual is distinct from '[{"type":"trial_deadline","fireAt":"2026-11-25T02:00:00Z","gameDate":"2026-11-25","route":"/quests","hoursLeft":2,"trialTitle":"Survival circuit"},{"type":"daily_quest","fireAt":"2026-11-25T07:00:00Z","gameDate":"2026-11-25","route":"/quests","hoursLeft":null,"trialTitle":null}]'::jsonb then
    raise exception 'planned_notifications mismatch (%): got %', 'trial deadline after the rollover: its reminder belongs to the next game day', v_actual;
  end if;

  -- a trial reminder whose time has already passed is not planned
  v_count := v_count + 1;
  v_actual := public.planned_notifications('{"timeZone":"Europe/Berlin","rulesFrom":"2026-11-01","days":[{"gameDate":"2026-11-24","mode":"standard","dayKind":"normal","coreTotal":4,"coreRemaining":0},{"gameDate":"2026-11-25","mode":"standard","dayKind":"safe","coreTotal":4,"coreRemaining":4}],"trial":{"deadline":"2026-11-24T21:00:00Z","title":"Survival circuit"}}'::jsonb,
    '{"penaltyWarning":true,"finalHour":true,"trialDeadline":true,"dailyQuest":true,"morningTime":"08:00"}'::jsonb, timestamptz '2026-11-24T20:00:00Z');
  if v_actual is distinct from '[]'::jsonb then
    raise exception 'planned_notifications mismatch (%): got %', 'a trial reminder whose time has already passed is not planned', v_actual;
  end if;

  -- before the Phase 2 rules epoch: no penalty alerts, the daily quest still comes
  v_count := v_count + 1;
  v_actual := public.planned_notifications('{"timeZone":"Europe/Berlin","rulesFrom":"2026-11-25","days":[{"gameDate":"2026-11-24","mode":"standard","dayKind":"normal","coreTotal":4,"coreRemaining":2},{"gameDate":"2026-11-25","mode":"standard","dayKind":"normal","coreTotal":4,"coreRemaining":4}],"trial":null}'::jsonb,
    '{"penaltyWarning":true,"finalHour":true,"trialDeadline":true,"dailyQuest":true,"morningTime":"08:00"}'::jsonb, timestamptz '2026-11-24T11:00:00Z');
  if v_actual is distinct from '[{"type":"daily_quest","fireAt":"2026-11-25T07:00:00Z","gameDate":"2026-11-25","route":"/quests","hoursLeft":null,"trialTitle":null}]'::jsonb then
    raise exception 'planned_notifications mismatch (%): got %', 'before the Phase 2 rules epoch: no penalty alerts, the daily quest still comes', v_actual;
  end if;

  -- warning and daily quest switched off: only the final hour remains
  v_count := v_count + 1;
  v_actual := public.planned_notifications('{"timeZone":"Europe/Berlin","rulesFrom":"2026-11-01","days":[{"gameDate":"2026-11-24","mode":"standard","dayKind":"normal","coreTotal":4,"coreRemaining":2},{"gameDate":"2026-11-25","mode":"standard","dayKind":"normal","coreTotal":4,"coreRemaining":4}],"trial":null}'::jsonb,
    '{"penaltyWarning":false,"finalHour":true,"trialDeadline":true,"dailyQuest":false,"morningTime":"08:00"}'::jsonb, timestamptz '2026-11-24T11:00:00Z');
  if v_actual is distinct from '[{"type":"final_hour","fireAt":"2026-11-25T01:00:00Z","gameDate":"2026-11-24","route":"/quests","hoursLeft":null,"trialTitle":null}]'::jsonb then
    raise exception 'planned_notifications mismatch (%): got %', 'warning and daily quest switched off: only the final hour remains', v_actual;
  end if;

  -- morning time 07:30
  v_count := v_count + 1;
  v_actual := public.planned_notifications('{"timeZone":"Europe/Berlin","rulesFrom":"2026-11-01","days":[{"gameDate":"2026-11-24","mode":"standard","dayKind":"normal","coreTotal":4,"coreRemaining":0},{"gameDate":"2026-11-25","mode":"standard","dayKind":"normal","coreTotal":4,"coreRemaining":4}],"trial":null}'::jsonb,
    '{"penaltyWarning":true,"finalHour":true,"trialDeadline":true,"dailyQuest":true,"morningTime":"07:30"}'::jsonb, timestamptz '2026-11-24T11:00:00Z');
  if v_actual is distinct from '[{"type":"daily_quest","fireAt":"2026-11-25T06:30:00Z","gameDate":"2026-11-25","route":"/quests","hoursLeft":null,"trialTitle":null}]'::jsonb then
    raise exception 'planned_notifications mismatch (%): got %', 'morning time 07:30', v_actual;
  end if;

  -- no core quest counts tomorrow: no daily quest
  v_count := v_count + 1;
  v_actual := public.planned_notifications('{"timeZone":"Europe/Berlin","rulesFrom":"2026-11-01","days":[{"gameDate":"2026-11-24","mode":"standard","dayKind":"normal","coreTotal":4,"coreRemaining":0},{"gameDate":"2026-11-25","mode":"standard","dayKind":"rest","coreTotal":0,"coreRemaining":0}],"trial":null}'::jsonb,
    '{"penaltyWarning":true,"finalHour":true,"trialDeadline":true,"dailyQuest":true,"morningTime":"08:00"}'::jsonb, timestamptz '2026-11-24T11:00:00Z');
  if v_actual is distinct from '[]'::jsonb then
    raise exception 'planned_notifications mismatch (%): got %', 'no core quest counts tomorrow: no daily quest', v_actual;
  end if;

  -- early morning: today's daily quest, warning and final hour are all ahead
  v_count := v_count + 1;
  v_actual := public.planned_notifications('{"timeZone":"Europe/Berlin","rulesFrom":"2026-11-01","days":[{"gameDate":"2026-11-24","mode":"standard","dayKind":"normal","coreTotal":4,"coreRemaining":4},{"gameDate":"2026-11-25","mode":"standard","dayKind":"normal","coreTotal":4,"coreRemaining":4}],"trial":null}'::jsonb,
    '{"penaltyWarning":true,"finalHour":true,"trialDeadline":true,"dailyQuest":true,"morningTime":"08:00"}'::jsonb, timestamptz '2026-11-24T04:00:00Z');
  if v_actual is distinct from '[{"type":"daily_quest","fireAt":"2026-11-24T07:00:00Z","gameDate":"2026-11-24","route":"/quests","hoursLeft":null,"trialTitle":null},{"type":"penalty_warning","fireAt":"2026-11-24T22:00:00Z","gameDate":"2026-11-24","route":"/quests","hoursLeft":4,"trialTitle":null},{"type":"final_hour","fireAt":"2026-11-25T01:00:00Z","gameDate":"2026-11-24","route":"/quests","hoursLeft":null,"trialTitle":null}]'::jsonb then
    raise exception 'planned_notifications mismatch (%): got %', 'early morning: today''s daily quest, warning and final hour are all ahead', v_actual;
  end if;

  raise notice 'notification planner parity: % vectors passed', v_count;
  v_count := 0;
  v_count := v_count + 1;
  if public.morning_time_allowed('03:00') is distinct from true then
    raise exception 'morning_time_allowed(%) should be %', '03:00', true;
  end if;
  v_count := v_count + 1;
  if public.morning_time_allowed('02:59') is distinct from false then
    raise exception 'morning_time_allowed(%) should be %', '02:59', false;
  end if;
  v_count := v_count + 1;
  if public.morning_time_allowed('08:00') is distinct from true then
    raise exception 'morning_time_allowed(%) should be %', '08:00', true;
  end if;
  v_count := v_count + 1;
  if public.morning_time_allowed('20:59') is distinct from true then
    raise exception 'morning_time_allowed(%) should be %', '20:59', true;
  end if;
  v_count := v_count + 1;
  if public.morning_time_allowed('21:00') is distinct from false then
    raise exception 'morning_time_allowed(%) should be %', '21:00', false;
  end if;
  v_count := v_count + 1;
  if public.morning_time_allowed('8:00') is distinct from false then
    raise exception 'morning_time_allowed(%) should be %', '8:00', false;
  end if;
  v_count := v_count + 1;
  if public.morning_time_allowed('07:60') is distinct from false then
    raise exception 'morning_time_allowed(%) should be %', '07:60', false;
  end if;
  raise notice 'morning time bounds parity: % cases passed', v_count;
end;
$$;
