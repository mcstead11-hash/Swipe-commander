-- App Stats: a private page of totals in the app (Matt 2026-12-25; src/ui/AppStats.tsx, src/engine/appStats.ts).
-- Only people in insights.viewers can read it, and the check is here, not in the app. Nobody else gets anything but null.
-- It returns totals only: no account ids, emails or deck names. The app shows the page only when can_see_stats() says so,
-- so it works before this runs. Needs 20261212_insights.sql and 20261213b_public_decks.sql. Safe to run more than once.
--
-- Let someone else see it (SQL editor):
--   insert into insights.viewers select id from public.profiles where username = '<name>' on conflict do nothing;

create table if not exists insights.viewers (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table insights.viewers enable row level security; -- no policies: only the functions below read it
revoke all on insights.viewers from public, anon, authenticated;

-- Accounts that were us testing in the Claude app's browser, not people. The app stopped logging those on 2026-12-25;
-- this leaves out the ones from before. Guests only, so a real account can never end up here.
create table if not exists insights.testers (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table insights.testers enable row level security;
revoke all on insights.testers from public, anon, authenticated;
insert into insights.testers select distinct s.user_id from auth.sessions s join auth.users u on u.id = s.user_id
  where u.is_anonymous and s.user_agent ~ '\mClaude/[0-9]' on conflict do nothing;

create or replace function public.can_see_stats() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_member() and exists (select 1 from insights.viewers where user_id = auth.uid())
$$;

-- p_days: how many days back, today included (the activity log keeps 120). p_tz: where a day starts and ends.
-- p_without_me: leave out the viewer's own activity.
-- Activity rows are written by the app on people's devices, so nothing in them is trusted to be a number.
create or replace function public.app_stats(p_days int default 30, p_tz text default 'UTC', p_without_me boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  tz text := coalesce((select name from pg_catalog.pg_timezone_names where name = p_tz limit 1), 'UTC');
  today date := (now() at time zone tz)::date;
  first_day date := today - (least(greatest(coalesce(p_days, 30), 1), 120) - 1);
  since timestamptz := first_day::timestamp at time zone tz;
begin
  if not public.can_see_stats() then return null; end if;
  return (
    with ev as materialized (
      select user_id, id, at, (at at time zone tz)::date as day, kind, deck_id, card, data->>'dir' as dir,
        data->>'strong' = 'true' as strong, data->>'what' as what, coalesce(data->>'imported' = 'true', false) as imported,
        data->>'land' = 'true' as land,
        case when data->>'size' ~ '^[0-9]{1,3}$' then (data->>'size')::int else 0 end as size
      from public.events
      where at >= since and at <= now() and not (coalesce(p_without_me, false) and user_id = me)
        and not exists (select 1 from insights.testers t where t.user_id = events.user_id)
    ),
    -- Swipes that counted: one taken back with Undo doesn't.
    sw as materialized (
      select * from (
        select user_id, day, card, land, dir, strong, kind,
          lead(kind) over (partition by user_id, deck_id, card order by at, id) as next_kind
        from ev where (kind = 'swipe' and dir in ('right', 'left', 'up')) or (kind = 'undo' and what = 'swipe')
      ) x where kind = 'swipe' and next_kind is distinct from 'undo'
    ),
    -- Each person's record on a card, so one busy person counts as one person.
    per as (
      select card, user_id, bool_or(land) as land, count(*) as n, count(*) filter (where dir = 'right') as yes, count(*) filter (where dir = 'left') as no,
        count(*) filter (where dir = 'up') as maybe
      from sw where card is not null group by 1, 2
    ),
    overall as (
      select coalesce(avg((dir = 'right')::int), 0) as yes, coalesce(avg((dir = 'left')::int), 0) as no from sw
    ),
    -- Scores lean towards the average until enough people have seen a card (as if 2 average people had swiped it too).
    cards as (
      select p.card, coalesce(bool_or(p.land), false) as land, count(*) as people, sum(p.yes) as yes, sum(p.no) as no, sum(p.maybe) as maybe,
        (sum(p.yes::numeric / p.n) + 2 * max(o.yes)) / (count(*) + 2) as loved,
        (sum(p.no::numeric / p.n) + 2 * max(o.no)) / (count(*) + 2) as skipped
      from per p cross join overall o group by 1
    ),
    -- The top 15 spells and top 15 lands of each: together, lands crowd out the rest.
    loved as (
      select *, row_number() over (partition by land order by loved desc, yes desc, card) as rn from cards where yes > no
    ),
    skipped as (
      select *, row_number() over (partition by land order by skipped desc, no desc, card) as rn from cards where no > yes
    ),
    -- Decks started from scratch in this window, and how far each got.
    made as (
      select user_id, deck_id from ev where kind = 'deck_created' and deck_id is not null group by 1, 2 having not bool_or(imported)
    ),
    decks as (
      select m.user_id, m.deck_id, count(*) filter (where e.kind = 'swipe') as swipes, max(e.size) as size,
        bool_or(e.kind = 'deck_full') or max(e.size) >= 100 as finished,
        bool_or(e.kind = 'deck_deleted') or max(e.at) < now() - interval '7 days' as quiet
      from made m join ev e on e.user_id = m.user_id and e.deck_id = m.deck_id group by 1, 2
    ),
    stops as (
      select user_id, case
        when finished then 'finished'
        when not quiet then 'going'
        when swipes = 0 and size <= 2 then 'none'
        when size < 25 then 'u25' when size < 50 then 'u50' when size < 75 then 'u75' else 'u100' end as stage
      from decks
    )
    select jsonb_build_object(
      'from', first_day, 'to', today,
      'people', (select count(distinct user_id) from ev),
      'swipers', (select count(distinct user_id) from sw),
      'yes', (select count(*) from sw where dir = 'right'),
      'no', (select count(*) from sw where dir = 'left'),
      'maybe', (select count(*) from sw where dir = 'up'),
      'love', (select count(*) from sw where dir = 'right' and strong),
      'never', (select count(*) from sw where dir = 'left' and strong),
      'days', coalesce((select jsonb_agg(jsonb_build_object('day', day, 'swipes', n, 'people', people) order by day)
        from (select day, count(*) as n, count(distinct user_id) as people from sw group by 1) d), '[]'::jsonb),
      'loved', coalesce((select jsonb_agg(jsonb_build_object('card', card, 'land', land, 'yes', yes, 'no', no, 'maybe', maybe, 'people', people) order by rn, land)
        from loved where rn <= 15), '[]'::jsonb),
      'skipped', coalesce((select jsonb_agg(jsonb_build_object('card', card, 'land', land, 'yes', yes, 'no', no, 'maybe', maybe, 'people', people) order by rn, land)
        from skipped where rn <= 15), '[]'::jsonb),
      'decks', (select count(*) from decks), 'builders', (select count(distinct user_id) from decks),
      'stops', coalesce((select jsonb_object_agg(stage, jsonb_build_object('decks', n, 'people', people))
        from (select stage, count(*) as n, count(distinct user_id) as people from stops group by 1) s), '{}'::jsonb)
    )
  );
end $$;

revoke all on function public.can_see_stats(), public.app_stats(int, text, boolean) from public, anon;
grant execute on function public.can_see_stats(), public.app_stats(int, text, boolean) to authenticated;

-- Matt's account sees it.
insert into insights.viewers select id from public.profiles where username = 'joe_mama' on conflict do nothing;
