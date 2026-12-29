-- "This Is Me" on New Visitors (Matt 2026-12-29; src/ui/NewVisitors.tsx, src/state/account.ts).
-- The viewer's own browsers, so New Visitors and "Leave out my own activity" don't count them as other people.
-- Two ways in: tapping This Is Me on a row, and signing in on a browser that had been a guest (the app sends that
-- browser's old guest ids). Never by address alone: people on the same Wi-Fi share one, and phones change theirs.
-- Needs 20261225c_app_stats.sql and 20261229_app_visitors.sql; replaces app_stats and app_visitors. Safe to run more than once.

-- mine = false is a "Not Me": it stays, so signing in again doesn't put the browser back.
create table if not exists insights.mine (
  user_id uuid primary key references auth.users (id) on delete cascade,
  viewer_id uuid not null references auth.users (id) on delete cascade,
  mine boolean not null default true,
  at timestamptz not null default now()
);
alter table insights.mine enable row level security; -- no policies: only the functions below use it
revoke all on insights.mine from public, anon, authenticated;

-- What a row is called outside the database: never the account id itself.
create or replace function insights.visitor_key(p_id uuid) returns text
language sql immutable set search_path = '' as $$ select md5('visitor:' || p_id::text) $$;
revoke all on function insights.visitor_key(uuid) from public, anon, authenticated;

-- This Is Me / Not Me on one row. False when there's no such row.
create or replace function public.mark_visitor(p_key text, p_mine boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not public.can_see_stats() then return null; end if;
  insert into insights.mine (user_id, viewer_id, mine)
    select u.id, auth.uid(), coalesce(p_mine, true) from auth.users u
    where insights.visitor_key(u.id) = p_key and not exists (select 1 from insights.viewers v where v.user_id = u.id)
    on conflict (user_id) do update set viewer_id = excluded.viewer_id, mine = excluded.mine, at = now();
  return found;
end $$;

-- The guest ids this browser had before signing in. Does nothing for anyone who can't see App Stats.
create or replace function public.my_browsers(p_guests uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.can_see_stats() then return; end if;
  insert into insights.mine (user_id, viewer_id)
    select u.id, auth.uid() from auth.users u where u.id = any (p_guests[1:20]) and u.is_anonymous
    on conflict (user_id) do nothing;
end $$;

-- As in 20261225c, plus: p_without_me also leaves out the viewer's own browsers.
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
      where at >= since and at <= now() and not (coalesce(p_without_me, false) and (user_id = me
          or exists (select 1 from insights.mine m where m.user_id = events.user_id and m.viewer_id = me and m.mine)))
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

-- As in 20261229_app_visitors, plus: the viewer's own browsers are listed apart (mine) and not counted, and rows have a key.
create or replace function public.app_visitors(p_days int default 7, p_tz text default 'UTC') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  tz text := coalesce((select name from pg_catalog.pg_timezone_names where name = p_tz limit 1), 'UTC');
  today date := (now() at time zone tz)::date;
  since timestamptz := (today - (least(greatest(coalesce(p_days, 7), 1), 120) - 1))::timestamp at time zone tz;
begin
  if not public.can_see_stats() then return null; end if;
  return (
    with fresh as materialized (
      select u.id, u.created_at, coalesce(u.is_anonymous, false) as guest,
        exists (select 1 from insights.mine m where m.user_id = u.id and m.viewer_id = auth.uid() and m.mine) as mine
      from auth.users u
      where u.created_at >= since
        and not exists (select 1 from insights.testers t where t.user_id = u.id)
        and not exists (select 1 from insights.viewers v where v.user_id = u.id)
        and not exists (select 1 from auth.sessions s where s.user_id = u.id
          and s.user_agent ~* '(bot\M|crawl|spider|headless|lighthouse|\mclaude/[0-9]|Nexus 5X Build/MMB29P)')
    ),
    -- Written by the app on people's devices, so nothing in data is trusted to be a number.
    ev as materialized (
      select e.user_id, e.id, e.at, e.received_at, e.kind, e.deck_id, e.card, e.data->>'dir' as dir, e.data->>'what' as what,
        e.data->>'src' as src, e.data->>'step' as step,
        case when e.data->>'size' ~ '^[0-9]{1,3}$' then (e.data->>'size')::int end as size
      from public.events e join fresh f on f.id = e.user_id
    ),
    -- As in app_stats: a swipe taken back with Undo doesn't count.
    sw as (
      select user_id, count(*) as n from (
        select user_id, kind, lead(kind) over (partition by user_id, deck_id, card order by at, id) as next_kind
        from ev where (kind = 'swipe' and dir in ('right', 'left', 'up')) or (kind = 'undo' and what = 'swipe')
      ) x where kind = 'swipe' and next_kind is distinct from 'undo' group by 1
    ),
    did as (
      select user_id, max(received_at) as last,
        count(distinct deck_id) filter (where kind = 'deck_created') as decks,
        count(distinct deck_id) filter (where kind = 'deck_full') as finished,
        (array_agg(size order by at desc, id desc) filter (where size is not null and deck_id is not null))[1] as size,
        (array_agg(src order by at, id) filter (where src is not null))[1] as src,
        (array_agg(step order by at desc, id desc) filter (where kind = 'step'))[1] as step
      from ev group by 1
    ),
    everyone as (
      select f.created_at, f.guest, f.mine, d.*, coalesce(s.n, 0) as swipes
      from fresh f join did d on d.user_id = f.id left join sw s on s.user_id = f.id
    ),
    active as (select * from everyone where not mine),
    line as (
      select mine, last, jsonb_build_object('key', insights.visitor_key(user_id),
          'first', (extract(epoch from created_at) * 1000)::bigint, 'last', (extract(epoch from last) * 1000)::bigint,
          'swipes', swipes, 'decks', decks, 'finished', finished, 'size', size, 'member', not guest,
          'src', left(src, 20), 'step', left(step, 20)) as j
      from (select *, row_number() over (partition by mine order by last desc) as rn from everyone) e where rn <= 100
    )
    select jsonb_build_object(
      'now', (extract(epoch from now()) * 1000)::bigint,
      'people', (select count(*) from active),
      'today', (select count(*) from active where created_at >= today::timestamp at time zone tz),
      'swiped', (select count(*) from active where swipes > 0),
      'started', (select count(*) from active where decks > 0),
      'finished', (select count(*) from active where finished > 0),
      'idle', (select count(*) from fresh f where not f.mine and not exists (select 1 from did d where d.user_id = f.id)),
      'list', coalesce((select jsonb_agg(j order by last desc) from line where not mine), '[]'::jsonb),
      'mine', coalesce((select jsonb_agg(j order by last desc) from line where mine), '[]'::jsonb)
    )
  );
end $$;

revoke all on function public.mark_visitor(text, boolean), public.my_browsers(uuid[]), public.app_stats(int, text, boolean), public.app_visitors(int, text) from public, anon;
grant execute on function public.mark_visitor(text, boolean), public.my_browsers(uuid[]), public.app_stats(int, text, boolean), public.app_visitors(int, text) to authenticated;

-- Once, for guests from before this: the same browser version at the same address as a viewer's own sign-in.
insert into insights.mine (user_id, viewer_id)
  select distinct on (u.id) u.id, v.user_id
  from insights.viewers v join auth.sessions own on own.user_id = v.user_id
    join auth.sessions s on s.ip = own.ip and s.user_agent = own.user_agent and s.user_id <> own.user_id
    join auth.users u on u.id = s.user_id and u.is_anonymous
  where u.created_at < timestamptz '2026-12-29 21:00+00'
  order by u.id on conflict (user_id) do nothing;
