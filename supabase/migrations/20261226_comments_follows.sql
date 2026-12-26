-- Comments on published decks and following builders (Matt 2026-12-24, brought in line with reports 2026-12-26).
-- Needs 20261225b_report_block.sql first (blocks, mutes, moderators); without it this stops and changes nothing.
-- Safe to run more than once. Running 20261225b again afterwards needs this one run again (mod_open counts comments here).
--
--   deck owner  removes any comment on their deck, turns comments off for it, or blocks the builder
--   anyone      reports a comment, guests too (gone for them at once; hidden for everyone after 3 members, until reviewed)
--   moderators  see reported comments in Browse > Reports, keep or remove them, and mute the author
-- No email or push: news stays in the app. Commenting and following need a real account.
-- Every table here has no API grants: reads and writes go through the functions below.

alter table public.shared_decks add column if not exists comments_off boolean not null default false;

create table if not exists public.deck_comments (
  id bigint generated always as identity primary key,
  share_id text not null references public.shared_decks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 500),
  at timestamptz not null default now(),
  hidden text check (hidden in ('owner', 'reports', 'moderator')), -- null = showing
  reviewed_at timestamptz -- a moderator looked: more reports no longer hide it on their own
);
create index if not exists deck_comments_share on public.deck_comments (share_id, id desc);
create index if not exists deck_comments_user on public.deck_comments (user_id, at desc);

create table if not exists public.comment_reports (
  comment_id bigint not null references public.deck_comments(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  member boolean not null, -- a real account, not a guest: only these count towards hiding a comment
  at timestamptz not null default now(),
  primary key (comment_id, user_id)
);
create index if not exists comment_reports_user on public.comment_reports (user_id, at desc);

create table if not exists public.follows (
  follower uuid not null references auth.users(id) on delete cascade,
  followee uuid not null references auth.users(id) on delete cascade,
  at timestamptz not null default now(),
  primary key (follower, followee),
  check (follower <> followee)
);
create index if not exists follows_followee on public.follows (followee);

alter table public.deck_comments enable row level security; -- no policies: only the functions below touch these
alter table public.comment_reports enable row level security;
alter table public.follows enable row level security;
revoke all on public.deck_comments, public.comment_reports, public.follows from anon, authenticated;

/* ---------- helpers (not callable from the app) ---------- */

-- Can the caller see this comment? Not when it's hidden, its author is muted, the deck's owner or the caller
-- blocked the author, or the caller reported it.
create or replace function public.comment_shows(c public.deck_comments, p_owner uuid) returns boolean language sql stable set search_path = '' as $$
  select c.hidden is null
    and not exists (select 1 from public.muted_users m where m.user_id = c.user_id)
    and not public.is_blocked(p_owner, c.user_id)
    and not public.is_blocked(auth.uid(), c.user_id)
    and not exists (select 1 from public.comment_reports r where r.comment_id = c.id and r.user_id = auth.uid())
$$;

create or replace function public.comment_json(c public.deck_comments, p public.profiles, p_owner uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'body', c.body, 'at', (extract(epoch from c.at) * 1000)::bigint,
    'by', p.username, 'avatar', public.public_avatar(p.avatar_url),
    'mine', coalesce(c.user_id = auth.uid(), false), 'owner', c.user_id = p_owner)
$$;

/* ---------- comments ---------- */

-- A published deck's comments, newest first, 30 at a time (p_before = the last id already shown).
create or replace function public.comments_page(p_id text, p_before bigint default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'off', s.comments_off,
    'total', case when s.comments_off then 0 else (select count(*) from public.deck_comments c where c.share_id = s.id and public.comment_shows(c, s.user_id)) end,
    'comments', case when s.comments_off then '[]'::jsonb else coalesce((
      select jsonb_agg(public.comment_json(c, p, s.user_id) order by c.id desc)
      from (select x.* from public.deck_comments x
            where x.share_id = s.id and (p_before is null or x.id < p_before) and public.comment_shows(x, s.user_id)
            order by x.id desc limit 30) t
      join public.deck_comments c on c.id = t.id
      join public.profiles p on p.id = c.user_id), '[]'::jsonb) end)
  from public.shared_decks s where s.id = p_id and s.listed
$$;

create or replace function public.add_comment(p_id text, p_body text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); owner uuid; txt text := btrim(coalesce(p_body, ''), E' \t\r\n'); c public.deck_comments; p public.profiles;
begin
  if not public.is_member() then raise exception 'sign in to comment'; end if;
  select * into p from public.profiles where id = uid;
  if p.username is null then raise exception 'pick a username'; end if;
  if txt = '' or char_length(txt) > 500 then raise exception 'bad comment'; end if;
  if txt ~* '(https?://|www\.)' then raise exception 'no links'; end if;
  select user_id into owner from public.shared_decks where id = p_id and listed and not comments_off;
  if owner is null or public.is_blocked(owner, uid) or exists (select 1 from public.muted_users where user_id = uid) then
    raise exception 'cannot comment';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('comment:' || uid::text, 0)); -- so a burst can't slip past the limits
  if (select count(*) from public.deck_comments where user_id = uid and at > now() - interval '5 minutes') >= 5
    or (select count(*) from public.deck_comments where user_id = uid and at > now() - interval '1 day') >= 50 then
    raise exception 'too many comments';
  end if;
  insert into public.deck_comments (share_id, user_id, body) values (p_id, uid, txt) returning * into c;
  return public.comment_json(c, p, owner);
end $$;

-- Your own comment goes for good. On your deck, someone else's is hidden (a report on it still reaches a moderator).
create or replace function public.delete_comment(p_comment bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  delete from public.deck_comments where id = p_comment and user_id = uid;
  if found then return; end if;
  update public.deck_comments c set hidden = coalesce(c.hidden, 'owner')
    from public.shared_decks s where c.id = p_comment and s.id = c.share_id and s.user_id = uid;
  if not found then raise exception 'not yours'; end if;
end $$;

create or replace function public.report_comment(p_comment bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  perform pg_advisory_xact_lock(hashtextextended('report:' || uid::text, 0)); -- so a burst can't slip past the limit
  if (select count(*) from public.comment_reports where user_id = uid and at > now() - interval '1 day') >= 20 then raise exception 'too many reports'; end if;
  if not exists (select 1 from public.deck_comments c join public.shared_decks s on s.id = c.share_id
                 where c.id = p_comment and s.listed and c.user_id <> uid) then raise exception 'cannot report'; end if;
  insert into public.comment_reports (comment_id, user_id, member) values (p_comment, uid, public.is_member()) on conflict do nothing;
  update public.deck_comments set hidden = 'reports'
    where id = p_comment and hidden is null and reviewed_at is null
      and (select count(*) from public.comment_reports where comment_id = p_comment and member) >= 3;
end $$;

-- Owner: turn comments off (or back on) for one published deck. Off hides them; nothing is deleted.
create or replace function public.set_comments_off(p_id text, p_off boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.shared_decks set comments_off = p_off where id = p_id and user_id = auth.uid();
  if not found then raise exception 'not yours'; end if;
end $$;

/* ---------- following ---------- */

-- What a builder's page needs beyond public_profile: follower count, and whether the caller follows them. Null when suspended.
create or replace function public.builder_state(p_username text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'followers', (select count(*) from public.follows where followee = p.id),
    'following', exists (select 1 from public.follows where followee = p.id and follower = auth.uid()))
  from public.profiles p where p.username = lower(p_username)
    and not exists (select 1 from public.suspended_users x where x.user_id = p.id)
$$;

create or replace function public.follow_builder(p_username text, p_on boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); who uuid;
begin
  if not public.is_member() then raise exception 'sign in to follow'; end if;
  select id into who from public.profiles where username = lower(p_username);
  if who is null or who = uid then raise exception 'cannot follow'; end if;
  if p_on then
    if exists (select 1 from public.suspended_users where user_id = who) or public.is_blocked(who, uid) or public.is_blocked(uid, who) then raise exception 'cannot follow'; end if;
    if (select count(*) from public.follows where follower = uid) >= 500 then raise exception 'too many follows'; end if;
    insert into public.follows (follower, followee) values (uid, who) on conflict do nothing;
  else
    delete from public.follows where follower = uid and followee = who;
  end if;
  return public.builder_state(p_username);
end $$;

/* ---------- Browse > Following, Browse > Comments, and the count on Home ---------- */

create or replace function public.following_decks(p_limit int default 24, p_offset int default 0) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'following', (select count(*) from public.follows where follower = auth.uid()),
    'decks', coalesce((
      select jsonb_agg(public.deck_card(s, p) order by s.listed_at desc, s.id)
      from (select x.id from public.shared_decks x join public.follows f on f.followee = x.user_id and f.follower = auth.uid()
            where x.listed and not exists (select 1 from public.deck_reports r where r.user_id = auth.uid() and r.share_id = x.id)
            order by x.listed_at desc, x.id
            limit least(greatest(p_limit, 1), 60) offset greatest(p_offset, 0)) t
      join public.shared_decks s on s.id = t.id
      join public.profiles p on p.id = s.user_id), '[]'::jsonb))
$$;

-- Other people's comments on my decks, and on decks where I commented first.
create or replace function public.comments_for_me(p_uid uuid) returns setof public.deck_comments
language sql stable set search_path = '' as $$
  select c.* from public.deck_comments c join public.shared_decks s on s.id = c.share_id
  where s.listed and not s.comments_off and c.user_id <> p_uid
    and (s.user_id = p_uid or exists (select 1 from public.deck_comments m where m.share_id = s.id and m.user_id = p_uid and m.id < c.id))
    and not public.is_blocked(p_uid, s.user_id)
    and public.comment_shows(c, s.user_id)
$$;

create or replace function public.my_comments() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(public.comment_json(c, p, s.user_id)
      || jsonb_build_object('deck', s.id, 'deckName', s.data->'name', 'myDeck', s.user_id = auth.uid()) order by c.id desc), '[]'::jsonb)
  from (select * from public.comments_for_me(auth.uid()) order by id desc limit 50) t
  join public.deck_comments c on c.id = t.id
  join public.shared_decks s on s.id = c.share_id
  join public.profiles p on p.id = c.user_id
$$;

-- New since the caller last looked (times in ms): comments for me, decks from builders I follow.
create or replace function public.social_news(p_comments bigint default 0, p_decks bigint default 0) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'comments', (select count(*) from public.comments_for_me(auth.uid()) c where c.at > to_timestamp(p_comments / 1000.0)),
    'decks', (select count(*) from public.shared_decks s join public.follows f on f.followee = s.user_id and f.follower = auth.uid()
              where s.listed and s.listed_at > greatest(f.at, to_timestamp(p_decks / 1000.0))
                and not exists (select 1 from public.deck_reports r where r.user_id = auth.uid() and r.share_id = s.id)))
$$;

/* ---------- moderators (the comments part of Browse > Reports) ---------- */

-- Same as in 20261225b, plus reported comments. null = not a moderator.
create or replace function public.mod_open() returns int
language sql stable security definer set search_path = '' as $$
  select case when public.is_moderator() then
    ((select count(distinct share_id) from public.deck_reports where done_at is null)
    + (select count(distinct who) from public.builder_reports where done_at is null)
    + (select count(*) from public.deck_comments c where c.reviewed_at is null and exists (select 1 from public.comment_reports r where r.comment_id = c.id)))::int end
$$;

create or replace function public.mod_comments() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_moderator() then return null; end if;
  return jsonb_build_object(
    'reports', coalesce((select jsonb_agg(public.comment_json(c, p, s.user_id) || jsonb_build_object(
        'deck', s.id, 'deckName', s.data->'name', 'hidden', c.hidden is not null,
        'reports', (select count(*) from public.comment_reports r where r.comment_id = c.id)) order by c.id desc)
      from public.deck_comments c join public.shared_decks s on s.id = c.share_id join public.profiles p on p.id = c.user_id
      where c.reviewed_at is null and exists (select 1 from public.comment_reports r where r.comment_id = c.id)), '[]'::jsonb),
    'muted', coalesce((select jsonb_agg(p.username order by m.at desc) from public.muted_users m join public.profiles p on p.id = m.user_id where p.username is not null
      and not exists (select 1 from public.suspended_users x where x.user_id = m.user_id)), '[]'::jsonb)); -- suspended ones have their own list
end $$;

-- Keep a reported comment (shows again unless the deck's owner removed it) or remove it for good.
create or replace function public.mod_comment(p_comment bigint, p_keep boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_moderator() then raise exception 'not allowed'; end if;
  update public.deck_comments set reviewed_at = now(),
    hidden = case when not p_keep then 'moderator' when hidden = 'owner' then 'owner' end
  where id = p_comment;
end $$;

-- Mute a builder: no new comments, and their old ones stop showing. Undo brings them back.
create or replace function public.mod_mute(p_username text, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare who uuid;
begin
  if not public.is_moderator() then raise exception 'not allowed'; end if;
  select id into who from public.profiles where username = lower(p_username);
  if who is null then raise exception 'no such builder'; end if;
  if p_on and exists (select 1 from public.moderators where user_id = who) then raise exception 'is a moderator'; end if;
  if p_on then insert into public.muted_users (user_id) values (who) on conflict do nothing;
  else delete from public.muted_users where user_id = who; end if;
end $$;

/* ---------- who can call what ---------- */

revoke all on function public.comment_shows(public.deck_comments, uuid),
  public.comment_json(public.deck_comments, public.profiles, uuid), public.comments_for_me(uuid) from public, anon, authenticated;
revoke all on function public.comments_page(text, bigint), public.builder_state(text) from public;
grant execute on function public.comments_page(text, bigint), public.builder_state(text) to anon, authenticated;
revoke all on function public.add_comment(text, text), public.delete_comment(bigint), public.report_comment(bigint), public.set_comments_off(text, boolean),
  public.follow_builder(text, boolean), public.following_decks(int, int),
  public.my_comments(), public.social_news(bigint, bigint), public.mod_comments(), public.mod_comment(bigint, boolean), public.mod_mute(text, boolean) from public, anon;
grant execute on function public.add_comment(text, text), public.delete_comment(bigint), public.report_comment(bigint), public.set_comments_off(text, boolean),
  public.follow_builder(text, boolean), public.following_decks(int, int),
  public.my_comments(), public.social_news(bigint, bigint), public.mod_comments(), public.mod_comment(bigint, boolean), public.mod_mute(text, boolean) to authenticated;
