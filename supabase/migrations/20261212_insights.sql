-- Activity log + admin-only insights (Matt 2026-12-12). Users can only INSERT their own events;
-- nobody but the project owner (dashboard / SQL editor) can read them. The insights schema is not
-- exposed to the API.

create table public.events (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  at timestamptz not null default now(),          -- device time of the action
  received_at timestamptz not null default now(), -- server time
  kind text not null check (kind in ('swipe','love','add','remove','cut','undo','finish','deck_created','deck_full','deck_deleted')),
  deck_id text check (char_length(deck_id) <= 64),
  commander text check (char_length(commander) <= 200),
  card text check (char_length(card) <= 200),
  data jsonb check (pg_column_size(data) <= 2048)
);
alter table public.events enable row level security;
create policy "insert own events" on public.events for insert to authenticated with check ((select auth.uid()) = user_id);
revoke all on public.events from anon, authenticated;
grant insert (user_id, at, kind, deck_id, commander, card, data) on public.events to authenticated;
create index events_at on public.events (at);
create index events_kind_cmdr on public.events (kind, commander);

create schema if not exists insights;
revoke all on schema insights from public, anon, authenticated;

-- Daily rollup kept forever; raw events older than 120 days are trimmed (free-tier size).
create table insights.card_daily (
  day date not null, kind text not null, commander text not null default '', card text not null default '', dir text not null default '',
  n int not null, users int not null,
  primary key (day, kind, commander, card, dir)
);
alter table insights.card_daily enable row level security; -- no policies: only the owner (dashboard) reads it

create or replace function insights.rollup_and_trim() returns void language plpgsql security definer set search_path = '' as $$
declare cutoff date := (now() - interval '120 days')::date;
begin
  insert into insights.card_daily (day, kind, commander, card, dir, n, users)
  select at::date, kind, coalesce(commander,''), coalesce(card,''), coalesce(data->>'dir',''), count(*), count(distinct user_id)
  from public.events where at::date < cutoff
  group by 1,2,3,4,5
  on conflict (day, kind, commander, card, dir) do update set n = insights.card_daily.n + excluded.n, users = greatest(insights.card_daily.users, excluded.users);
  delete from public.events where at::date < cutoff;
end $$;
revoke all on function insights.rollup_and_trim() from public, anon, authenticated;

-- Who's using it: daily active people, swipes and new decks.
create view insights.daily as
select at::date as day, count(distinct user_id) as people, count(*) filter (where kind = 'swipe') as swipes,
  count(*) filter (where kind = 'deck_created') as decks_started, count(*) filter (where kind = 'deck_full') as decks_reached_100
from public.events group by 1 order by 1 desc;

-- Most-built commanders.
create view insights.commanders as
select commander, count(*) filter (where kind = 'deck_created') as decks, count(distinct user_id) as people,
  count(*) filter (where kind = 'swipe') as swipes, count(*) filter (where kind = 'deck_full') as reached_100
from public.events where commander is not null group by 1 order by decks desc, swipes desc;

-- Every card's swipe record per commander: how often it's added vs skipped when shown.
create view insights.cards_by_commander as
select commander, card,
  count(*) filter (where data->>'dir' = 'right') as yes,
  count(*) filter (where data->>'dir' = 'left') as no,
  count(*) filter (where data->>'dir' = 'up') as maybe,
  count(*) filter (where (data->>'strong')::boolean) as strong,
  round(100.0 * count(*) filter (where data->>'dir' = 'right') / nullif(count(*), 0), 1) as yes_pct,
  count(distinct user_id) as people
from public.events where kind = 'swipe' and card is not null group by 1, 2;

-- Same, across all commanders.
create view insights.cards as
select card, count(*) filter (where data->>'dir' = 'right') as yes, count(*) filter (where data->>'dir' = 'left') as no,
  round(100.0 * count(*) filter (where data->>'dir' = 'right') / nullif(count(*), 0), 1) as yes_pct,
  count(distinct commander) as commanders, count(distinct user_id) as people
from public.events where kind = 'swipe' and card is not null group by 1 order by count(*) desc;

-- Themes people pick for their decks (from the deck direction when a deck is made).
create view insights.themes as
select trim(t) as theme, count(*) as decks, count(distinct user_id) as people
from public.events, unnest(string_to_array(data->>'themes', ',')) as t
where kind = 'deck_created' and coalesce(data->>'themes','') <> '' group by 1 order by decks desc;

-- Where decks stall: started > 10 swipes > 50 cards > 100 cards.
create view insights.funnel as
with per_deck as (
  select deck_id, max((data->>'size')::int) as size, count(*) filter (where kind = 'swipe') as swipes,
    bool_or(kind = 'deck_created') as started, bool_or(kind = 'deck_full') as is_full
  from public.events where deck_id is not null group by 1
)
select count(*) filter (where started) as started, count(*) filter (where started and swipes >= 10) as swiped_10,
  count(*) filter (where started and size >= 50) as reached_50, count(*) filter (where is_full) as reached_100
from per_deck;

-- Spice and bracket choices.
create view insights.deck_settings as
select data->>'spice' as spice, data->>'bracket' as bracket, data->>'format' as format, count(*) as decks
from public.events where kind = 'deck_created' group by 1, 2, 3 order by decks desc;

revoke all on all tables in schema insights from public, anon, authenticated;

create extension if not exists pg_cron;
select cron.schedule('insights-rollup', '17 4 * * *', 'select insights.rollup_and_trim()');
