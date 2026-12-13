-- Shareable deck links (Matt 2026-12-13). A share is a frozen copy of one deck's list that anyone with
-- the link can read: getswipeforge.com/?d=<id>. Nobody can list shares or see who made one: the table
-- has no API grants at all; reading and writing go through the two functions below.
-- Applied to Supabase project "swipeforge" (dedbpjqrmpbtzoggmtdp) on 2026-12-13. Kept here as the record.

create table public.shared_decks (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{8}$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  deck_id text not null check (char_length(deck_id) <= 64),
  data jsonb not null check (pg_column_size(data) <= 32768),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, deck_id)
);
alter table public.shared_decks enable row level security; -- no policies: only the functions below touch it
revoke all on public.shared_decks from anon, authenticated;

-- Share (or re-share) one of your decks. Same deck = same link, with the list updated.
create or replace function public.share_deck(p_deck_id text, p_data jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); sid text;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if jsonb_typeof(p_data) <> 'object' or pg_column_size(p_data) > 32768 then raise exception 'bad deck'; end if;
  select id into sid from public.shared_decks where user_id = uid and deck_id = p_deck_id;
  if sid is not null then
    update public.shared_decks set data = p_data, updated_at = now() where id = sid;
    return sid;
  end if;
  if (select count(*) from public.shared_decks where user_id = uid) >= 300 then raise exception 'too many shares'; end if;
  loop
    sid := translate(encode(extensions.gen_random_bytes(6), 'base64'), '+/', '-_');
    begin
      insert into public.shared_decks (id, user_id, deck_id, data) values (sid, uid, p_deck_id, p_data);
      return sid;
    exception when unique_violation then -- id taken (rare): roll again
    end;
  end loop;
end $$;
revoke all on function public.share_deck(text, jsonb) from public, anon;
grant execute on function public.share_deck(text, jsonb) to authenticated;

-- Read one share by its id. Never returns who made it.
create or replace function public.shared_deck(p_id text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select data || jsonb_build_object('updated', extract(epoch from updated_at)::bigint * 1000)
  from public.shared_decks where id = p_id
$$;
revoke all on function public.shared_deck(text) from public;
grant execute on function public.shared_deck(text) to anon, authenticated;

-- Stop sharing: the link stops working.
create or replace function public.unshare_deck(p_deck_id text) returns void
language sql security definer set search_path = '' as $$
  delete from public.shared_decks where user_id = auth.uid() and deck_id = p_deck_id
$$;
revoke all on function public.unshare_deck(text) from public, anon;
grant execute on function public.unshare_deck(text) to authenticated;

-- Growth tracking: shares made and shared links opened.
alter table public.events drop constraint if exists events_kind_check;
alter table public.events add constraint events_kind_check check (kind in
  ('swipe','love','add','remove','cut','undo','finish','deck_created','deck_full','deck_deleted','deck_shared','share_opened','share_copied'));

create or replace view insights.sharing as
select at::date as day,
  count(*) filter (where kind = 'deck_shared') as shares,
  count(distinct deck_id) filter (where kind = 'deck_shared') as decks_shared,
  count(*) filter (where kind = 'share_opened') as links_opened,
  count(distinct user_id) filter (where kind = 'share_opened') as people_opening,
  count(*) filter (where kind = 'share_copied') as built_from_share
from public.events where kind in ('deck_shared', 'share_opened', 'share_copied') group by 1 order by 1 desc;
revoke all on all tables in schema insights from public, anon, authenticated;
