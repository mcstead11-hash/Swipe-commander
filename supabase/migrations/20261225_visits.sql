-- Visits and where they came from (src/engine/visits.ts). Until this runs the app's visit rows are refused
-- and dropped; everything else in the activity log keeps working. Safe to run twice.
begin;
alter table public.events drop constraint if exists events_kind_check;
alter table public.events add constraint events_kind_check check (kind in
  ('swipe','love','add','remove','cut','undo','finish','deck_created','deck_full','deck_deleted','deck_shared','share_opened','share_copied','visit'));

-- One row per first source: how many people it brought, and how far they got.
-- "before" = already using SwipeForge when this was added.
create or replace view insights.sources as
with person as (
  select user_id,
    coalesce((array_agg(data->>'src' order by at) filter (where data->>'src' is not null))[1], 'before') as source,
    count(*) filter (where kind = 'swipe') as swipes,
    count(*) filter (where kind = 'deck_created') as decks,
    bool_or(kind = 'deck_full') as finished,
    bool_or(kind = 'deck_shared') as shared,
    max(at) - min(at) >= interval '7 days' as back_after_week
  from public.events group by 1
)
select source, count(*) as people,
  count(*) filter (where swipes >= 10) as swiped_10,
  count(*) filter (where decks > 0) as started_deck,
  count(*) filter (where finished) as finished_deck,
  count(*) filter (where shared) as shared_deck,
  count(*) filter (where back_after_week) as back_after_week
from person group by 1 order by people desc;
revoke all on all tables in schema insights from public, anon, authenticated;
commit;
