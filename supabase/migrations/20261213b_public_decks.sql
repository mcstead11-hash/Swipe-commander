-- Public decks, browsing and profiles (Matt 2026-12-13). Builds on shared_decks (20261213_shared_decks.sql).
-- A share stays an unlisted link until its owner turns on Publish: then it shows in Browse and on the
-- owner's public profile (@username + uploaded avatar only, never their account name or email), with a
-- primer, likes, views and forks. Unpublishing hides it again; Stop Sharing deletes it and its likes.
-- Every table here has no API grants: reads and writes go through the functions below.

alter table public.shared_decks
  add column if not exists listed boolean not null default false,
  add column if not exists listed_at timestamptz,
  add column if not exists primer text check (char_length(primer) <= 6000),
  add column if not exists commanders text[] not null default '{}',
  add column if not exists likes int not null default 0,
  add column if not exists views int not null default 0,
  add column if not exists forks int not null default 0;

-- Commander names lifted out of the shared list, so Browse can filter on them.
create or replace function public.shared_decks_commanders() returns trigger language plpgsql set search_path = '' as $$
begin
  new.commanders := coalesce((select array_agg(lower(x)) from jsonb_array_elements_text(
    case when jsonb_typeof(new.data->'commanders') = 'array' then new.data->'commanders' else '[]'::jsonb end) x), '{}');
  return new;
end $$;
revoke all on function public.shared_decks_commanders() from public, anon, authenticated;
drop trigger if exists shared_decks_commanders on public.shared_decks;
create trigger shared_decks_commanders before insert or update of data on public.shared_decks
  for each row execute function public.shared_decks_commanders();
update public.shared_decks set data = data; -- fill commanders on rows shared before this

create index if not exists shared_decks_listed_cmdr on public.shared_decks using gin (commanders) where listed;
create index if not exists shared_decks_listed_top on public.shared_decks (likes desc, forks desc, views desc) where listed;
create index if not exists shared_decks_listed_new on public.shared_decks (listed_at desc) where listed;

create table if not exists public.deck_likes (
  share_id text not null references public.shared_decks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  at timestamptz not null default now(),
  primary key (share_id, user_id)
);
create table if not exists public.deck_views (
  share_id text not null references public.shared_decks(id) on delete cascade,
  viewer uuid not null references auth.users(id) on delete cascade,
  day date not null default current_date,
  primary key (share_id, viewer, day)
);
create table if not exists public.deck_forks (
  share_id text not null references public.shared_decks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  primary key (share_id, user_id)
);
create index if not exists deck_likes_user on public.deck_likes (user_id);
create index if not exists deck_views_viewer on public.deck_views (viewer);
create index if not exists deck_forks_user on public.deck_forks (user_id);
alter table public.deck_likes enable row level security;
alter table public.deck_views enable row level security;
alter table public.deck_forks enable row level security;
revoke all on public.deck_likes, public.deck_views, public.deck_forks from anon, authenticated;

-- Signed in with a real account (not a guest).
create or replace function public.is_member() returns boolean language sql stable set search_path = '' as $$
  select auth.uid() is not null and coalesce((auth.jwt()->>'is_anonymous')::boolean, false) = false
$$;

-- Only pictures uploaded to SwipeForge's own avatars bucket are shown publicly (not Google/Discord photos).
create or replace function public.public_avatar(url text) returns text language sql immutable set search_path = '' as $$
  select case when url like '%/storage/v1/object/public/avatars/%' then url end
$$;

-- What Browse and profiles show for one deck.
create or replace function public.deck_card(s public.shared_decks, p public.profiles) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', s.id, 'name', s.data->'name', 'commanders', s.data->'commanders', 'bracket', s.data->'bracket',
    'format', s.data->'format', 'themes', s.data->'themes',
    'count', coalesce((select sum((c->>1)::int) from jsonb_array_elements(case when jsonb_typeof(s.data->'cards') = 'array' then s.data->'cards' else '[]'::jsonb end) c), 0)
             + coalesce(jsonb_array_length(case when jsonb_typeof(s.data->'commanders') = 'array' then s.data->'commanders' else '[]'::jsonb end), 0),
    'likes', s.likes, 'views', s.views, 'forks', s.forks, 'primer', s.primer is not null and s.primer <> '',
    'updated', (extract(epoch from s.updated_at) * 1000)::bigint,
    'by', p.username, 'avatar', public.public_avatar(p.avatar_url))
$$;

-- Owner: publish or unpublish a shared deck and set its primer. Publishing needs a real account with a username.
create or replace function public.publish_deck(p_deck_id text, p_listed boolean, p_primer text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); r public.shared_decks;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if p_listed and not public.is_member() then raise exception 'sign in to publish'; end if;
  if p_listed and not exists (select 1 from public.profiles where id = uid and username is not null) then raise exception 'pick a username'; end if;
  update public.shared_decks set
    listed = p_listed,
    listed_at = case when p_listed then coalesce(listed_at, now()) else null end,
    primer = nullif(left(btrim(coalesce(p_primer, primer, '')), 6000), '')
  where user_id = uid and deck_id = p_deck_id
  returning * into r;
  if r.id is null then raise exception 'not shared'; end if;
  return jsonb_build_object('id', r.id, 'listed', r.listed, 'primer', r.primer, 'likes', r.likes, 'views', r.views, 'forks', r.forks);
end $$;

-- Owner: the share and publish state of one of my decks (null when it isn't shared).
create or replace function public.my_share(p_deck_id text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', id, 'listed', listed, 'primer', primer, 'likes', likes, 'views', views, 'forks', forks)
  from public.shared_decks where user_id = auth.uid() and deck_id = p_deck_id
$$;

-- Anyone with the link: the public side of a shared deck. Author, primer and counts only once it's published.
create or replace function public.deck_page(p_id text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when s.listed then
      jsonb_build_object('listed', true, 'primer', s.primer, 'likes', s.likes, 'views', s.views, 'forks', s.forks,
        'by', p.username, 'avatar', public.public_avatar(p.avatar_url),
        'liked', exists (select 1 from public.deck_likes l where l.share_id = s.id and l.user_id = auth.uid()),
        'mine', s.user_id = auth.uid())
    else jsonb_build_object('listed', false, 'mine', s.user_id = auth.uid()) end
  from public.shared_decks s left join public.profiles p on p.id = s.user_id
  where s.id = p_id
$$;

-- Like or unlike a published deck (real accounts only, not your own). Returns the new like count.
create or replace function public.like_deck(p_id text, p_on boolean) returns int
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); n int; changed int;
begin
  if not public.is_member() then raise exception 'sign in to like'; end if;
  if not exists (select 1 from public.shared_decks where id = p_id and listed and user_id <> uid) then raise exception 'cannot like'; end if;
  if p_on then
    insert into public.deck_likes (share_id, user_id) values (p_id, uid) on conflict do nothing;
  else
    delete from public.deck_likes where share_id = p_id and user_id = uid;
  end if;
  get diagnostics changed = row_count;
  update public.shared_decks set likes = greatest(0, likes + case when changed = 0 then 0 when p_on then 1 else -1 end)
    where id = p_id returning likes into n;
  return n;
end $$;

-- Count a view of a published deck: once per viewer per day, never the owner's own.
create or replace function public.view_deck(p_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); changed int;
begin
  if uid is null then return; end if;
  if not exists (select 1 from public.shared_decks where id = p_id and listed and user_id <> uid) then return; end if;
  insert into public.deck_views (share_id, viewer) values (p_id, uid) on conflict do nothing;
  get diagnostics changed = row_count;
  if changed > 0 then update public.shared_decks set views = views + 1 where id = p_id; end if;
end $$;

-- Count a fork (Copy to My Decks / Fork) of a published deck: once per person.
create or replace function public.fork_deck(p_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); changed int;
begin
  if uid is null then return; end if;
  if not exists (select 1 from public.shared_decks where id = p_id and listed and user_id <> uid) then return; end if;
  insert into public.deck_forks (share_id, user_id) values (p_id, uid) on conflict do nothing;
  get diagnostics changed = row_count;
  if changed > 0 then update public.shared_decks set forks = forks + 1 where id = p_id; end if;
end $$;

-- Browse published decks, optionally for one commander. Sort: 'top' (likes, forks, views) or 'new'.
create or replace function public.browse_decks(p_commander text default null, p_sort text default 'top', p_limit int default 24, p_offset int default 0) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(public.deck_card(s, p) order by o.rn), '[]'::jsonb)
  from (
    select s.id, row_number() over (order by
      case when p_sort = 'new' then extract(epoch from s.listed_at) else s.likes * 4 + s.forks * 6 + s.views end desc,
      s.listed_at desc) rn
    from public.shared_decks s
    where s.listed and (p_commander is null or p_commander = '' or s.commanders @> array[lower(p_commander)])
    order by rn
    limit least(greatest(p_limit, 1), 60) offset greatest(p_offset, 0)
  ) o
  join public.shared_decks s on s.id = o.id
  left join public.profiles p on p.id = s.user_id
$$;

-- Commanders with the most published decks, for Browse's front page.
create or replace function public.browse_commanders(p_limit int default 24) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', name, 'decks', n) order by n desc, name), '[]'::jsonb)
  from (
    select s.data->'commanders'->>0 as name, count(*) n
    from public.shared_decks s where s.listed and s.data->'commanders'->>0 is not null
    group by 1 order by 2 desc, 1 limit least(greatest(p_limit, 1), 60)
  ) t
$$;

-- A builder's public profile: @username, uploaded avatar, join month and published decks. Null when unknown.
create or replace function public.public_profile(p_username text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'username', p.username, 'avatar', public.public_avatar(p.avatar_url),
    'joined', (extract(epoch from date_trunc('month', p.created_at)) * 1000)::bigint,
    'mine', p.id = auth.uid(),
    'likes', coalesce((select sum(likes) from public.shared_decks where user_id = p.id and listed), 0),
    'decks', coalesce((select jsonb_agg(public.deck_card(s, p) order by s.likes desc, s.listed_at desc)
                       from public.shared_decks s where s.user_id = p.id and s.listed), '[]'::jsonb))
  from public.profiles p where p.username = lower(p_username)
$$;

-- Decks I've liked (for Browse > Liked).
create or replace function public.my_liked_decks() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(public.deck_card(s, p) order by l.at desc), '[]'::jsonb)
  from public.deck_likes l join public.shared_decks s on s.id = l.share_id and s.listed
  left join public.profiles p on p.id = s.user_id
  where l.user_id = auth.uid()
$$;

revoke all on function public.is_member(), public.public_avatar(text), public.deck_card(public.shared_decks, public.profiles) from public, anon, authenticated;
revoke all on function public.publish_deck(text, boolean, text), public.my_share(text), public.like_deck(text, boolean),
  public.view_deck(text), public.fork_deck(text), public.my_liked_decks() from public, anon;
grant execute on function public.publish_deck(text, boolean, text), public.my_share(text), public.like_deck(text, boolean),
  public.view_deck(text), public.fork_deck(text), public.my_liked_decks() to authenticated;
revoke all on function public.deck_page(text), public.browse_decks(text, text, int, int), public.browse_commanders(int), public.public_profile(text) from public;
grant execute on function public.deck_page(text), public.browse_decks(text, text, int, int), public.browse_commanders(int), public.public_profile(text) to anon, authenticated;
