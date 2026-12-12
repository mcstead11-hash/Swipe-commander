-- Combo insights (2026-12-12). Swipe events carry data.combo = true when the card would finish a
-- 2-3 card infinite with what's already in the deck, and every event carries data.combos (the
-- deck's Off/Flag/Seek setting). Paste into the Supabase SQL editor; safe to run more than once.

-- Combo pieces people were shown: how often they said yes, by the deck's combo setting.
create or replace view insights.combo_pieces as
select card, data->>'combos' as combo_setting,
  count(*) filter (where data->>'dir' = 'right') as yes,
  count(*) filter (where data->>'dir' = 'left') as no,
  round(100.0 * count(*) filter (where data->>'dir' = 'right') / nullif(count(*), 0)) as yes_pct,
  count(distinct user_id) as people
from public.events where kind = 'swipe' and data->>'combo' = 'true'
group by 1, 2 order by count(*) filter (where data->>'dir' in ('right', 'left')) desc;

-- Which combo setting new decks use (Off / Flag / Seek), by bracket.
create or replace view insights.combo_settings as
select coalesce(data->>'combos', 'flag') as combo_setting, data->>'bracket' as bracket, count(*) as decks
from public.events where kind = 'deck_created' group by 1, 2 order by decks desc;

revoke all on all tables in schema insights from public, anon, authenticated;
