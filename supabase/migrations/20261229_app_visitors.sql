-- New Visitors, at the top of App Stats (Matt 2026-12-29; src/ui/NewVisitors.tsx, src/engine/appStats.ts).
-- Who is new and how far each one got. Same guard as the rest of App Stats: only insights.viewers, checked here.
-- One row per new browser or account, with counts and times only: no ids, emails, names, decks or browser details.
-- The app hides the section until this has run. Needs 20261225c_app_stats.sql. Safe to run more than once.
--
-- New = the account (every visitor gets a guest one) started in the window. Someone counts once they've done anything;
-- accounts with no activity at all are mostly bots, so they're only counted. Known bots and our own testing are left out.
-- The hourly traffic check counts people the same way: keep the two in step.

-- p_days: how many days back, today included. p_tz: where a day starts and ends.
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
      select u.id, u.created_at, coalesce(u.is_anonymous, false) as guest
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
    active as (
      select f.created_at, f.guest, d.*, coalesce(s.n, 0) as swipes
      from fresh f join did d on d.user_id = f.id left join sw s on s.user_id = f.id
    )
    select jsonb_build_object(
      'now', (extract(epoch from now()) * 1000)::bigint,
      'people', (select count(*) from active),
      'today', (select count(*) from active where created_at >= today::timestamp at time zone tz),
      'swiped', (select count(*) from active where swipes > 0),
      'started', (select count(*) from active where decks > 0),
      'finished', (select count(*) from active where finished > 0),
      'idle', (select count(*) from fresh f where not exists (select 1 from did d where d.user_id = f.id)),
      'list', coalesce((select jsonb_agg(jsonb_build_object(
          'first', (extract(epoch from created_at) * 1000)::bigint, 'last', (extract(epoch from last) * 1000)::bigint,
          'swipes', swipes, 'decks', decks, 'finished', finished, 'size', size, 'member', not guest,
          'src', left(src, 20), 'step', left(step, 20)) order by last desc)
        from (select * from active order by last desc limit 100) a), '[]'::jsonb)
    )
  );
end $$;

revoke all on function public.app_visitors(int, text) from public, anon;
grant execute on function public.app_visitors(int, text) to authenticated;
