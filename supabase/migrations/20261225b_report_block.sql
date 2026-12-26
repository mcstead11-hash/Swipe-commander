-- Reporting, blocking and takedowns for published decks and builders (Matt 2026-12-25).
-- Builds on 20261213b_public_decks.sql. Works with or without the comments migration, in either order: the tables
-- and helpers both need are written the same way in both. Safe to run more than once.
--
--   anyone      reports a deck or a builder (guests too), and stops seeing a deck they reported in Browse
--   members     block a builder: their decks leave the blocker's Browse and Liked, and they can't follow or comment
--   3 members   reporting one deck takes it out of Browse until a moderator looks (once kept, never again on its own)
--   moderators  see every report in the app, keep or take down the deck, suspend its builder, and undo either
--
-- The app shows Report and Block only when deck_page / public_profile say 'safety', so it works before this runs.
-- Every table here has no API grants: reads and writes go through the functions below.
--
-- Make someone a moderator (SQL editor):
--   insert into public.moderators select id from public.profiles where username = '<name>' on conflict do nothing;

create table if not exists public.user_blocks (
  blocker uuid not null references auth.users(id) on delete cascade,
  blocked uuid not null references auth.users(id) on delete cascade,
  at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
create index if not exists user_blocks_blocked on public.user_blocks (blocked);
create table if not exists public.muted_users ( -- can't comment (comments migration); a suspension sets it too
  user_id uuid primary key references auth.users(id) on delete cascade,
  at timestamptz not null default now()
);
create table if not exists public.moderators (
  user_id uuid primary key references auth.users(id) on delete cascade
);

-- One open report per person per deck or builder; done_at = a moderator dealt with it.
create table if not exists public.deck_reports (
  share_id text not null references public.shared_decks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  member boolean not null, -- a real account, not a guest: only these count towards hiding a deck
  reason text not null check (reason in ('offensive', 'harassment', 'spam', 'other')),
  note text check (char_length(note) <= 300),
  at timestamptz not null default now(),
  done_at timestamptz,
  primary key (share_id, user_id)
);
create index if not exists deck_reports_user on public.deck_reports (user_id, at desc);
create index if not exists deck_reports_open on public.deck_reports (share_id) where done_at is null;
create table if not exists public.builder_reports (
  who uuid not null references auth.users(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  reason text not null check (reason in ('offensive', 'harassment', 'spam', 'other')),
  note text check (char_length(note) <= 300),
  at timestamptz not null default now(),
  done_at timestamptz,
  primary key (who, user_id)
);
create index if not exists builder_reports_user on public.builder_reports (user_id, at desc);
create index if not exists builder_reports_open on public.builder_reports (who) where done_at is null;

-- Decks taken down. Keyed by the owner's deck, not the share, so sharing it again doesn't bring it back.
create table if not exists public.deck_removals (
  user_id uuid not null references auth.users(id) on delete cascade,
  deck_id text not null,
  by text not null check (by in ('reports', 'moderator')), -- reports: out of Browse, link still opens. moderator: link closed too
  at timestamptz not null default now(),
  primary key (user_id, deck_id)
);
create table if not exists public.suspended_users ( -- nothing of theirs shows publicly
  user_id uuid primary key references auth.users(id) on delete cascade,
  at timestamptz not null default now()
);
alter table public.shared_decks add column if not exists kept_at timestamptz; -- a moderator looked and kept it

alter table public.user_blocks enable row level security; -- no policies: only the functions below touch these
alter table public.muted_users enable row level security;
alter table public.moderators enable row level security;
alter table public.deck_reports enable row level security;
alter table public.builder_reports enable row level security;
alter table public.deck_removals enable row level security;
alter table public.suspended_users enable row level security;
revoke all on public.user_blocks, public.muted_users, public.moderators, public.deck_reports, public.builder_reports,
  public.deck_removals, public.suspended_users from anon, authenticated;

/* ---------- helpers (not callable from the app) ---------- */

create or replace function public.is_moderator() returns boolean language sql stable set search_path = '' as $$
  select public.is_member() and exists (select 1 from public.moderators where user_id = auth.uid())
$$;

create or replace function public.is_blocked(p_by uuid, p_who uuid) returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from public.user_blocks where blocker = p_by and blocked = p_who)
$$;

-- Why a deck is down: 'moderator' (taken down, or its builder is suspended), 'reports', or null when it isn't.
create or replace function public.deck_down(p_user uuid, p_deck_id text) returns text language sql stable set search_path = '' as $$
  select case when exists (select 1 from public.suspended_users where user_id = p_user) then 'moderator'
    else (select by from public.deck_removals where user_id = p_user and deck_id = p_deck_id) end
$$;

-- A deck that's down can't be listed, whoever asks. listed_at stays set while its owner wants it published
-- (publish_deck clears it when they don't), so bringing it back never publishes a deck made private meanwhile.
create or replace function public.shared_decks_down() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.listed and public.deck_down(new.user_id, new.deck_id) is not null then new.listed := false; end if;
  return new;
end $$;
drop trigger if exists shared_decks_down on public.shared_decks;
create trigger shared_decks_down before insert or update of listed on public.shared_decks
  for each row execute function public.shared_decks_down();

/* ---------- reporting ---------- */

create or replace function public.report_deck(p_id text, p_reason text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); s public.shared_decks;
begin
  if uid is null then raise exception 'not signed in'; end if;
  select * into s from public.shared_decks where id = p_id and user_id <> uid;
  if s.id is null then raise exception 'cannot report'; end if;
  perform pg_advisory_xact_lock(hashtextextended('report:' || uid::text, 0)); -- so a burst can't slip past the limit
  if (select count(*) from public.deck_reports where user_id = uid and at > now() - interval '1 day')
    + (select count(*) from public.builder_reports where user_id = uid and at > now() - interval '1 day') >= 20 then raise exception 'too many reports'; end if;
  insert into public.deck_reports (share_id, user_id, member, reason, note)
    values (p_id, uid, public.is_member(), p_reason, nullif(left(btrim(coalesce(p_note, '')), 300), ''))
    on conflict (share_id, user_id) do update set member = excluded.member, reason = excluded.reason, note = excluded.note, at = now(), done_at = null;
  if s.listed and s.kept_at is null
    and (select count(*) from public.deck_reports where share_id = p_id and member and done_at is null) >= 3 then
    insert into public.deck_removals (user_id, deck_id, by) values (s.user_id, s.deck_id, 'reports') on conflict do nothing;
    update public.shared_decks set listed = false where id = p_id;
  end if;
end $$;

create or replace function public.report_builder(p_username text, p_reason text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); target uuid;
begin
  if uid is null then raise exception 'not signed in'; end if;
  select id into target from public.profiles where username = lower(p_username);
  if target is null or target = uid then raise exception 'cannot report'; end if;
  perform pg_advisory_xact_lock(hashtextextended('report:' || uid::text, 0));
  if (select count(*) from public.deck_reports where user_id = uid and at > now() - interval '1 day')
    + (select count(*) from public.builder_reports where user_id = uid and at > now() - interval '1 day') >= 20 then raise exception 'too many reports'; end if;
  insert into public.builder_reports (who, user_id, reason, note)
    values (target, uid, p_reason, nullif(left(btrim(coalesce(p_note, '')), 300), ''))
    on conflict (who, user_id) do update set reason = excluded.reason, note = excluded.note, at = now(), done_at = null;
end $$;

/* ---------- blocking (the comments migration has the same two functions) ---------- */

create or replace function public.block_builder(p_username text, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); who uuid;
begin
  if not public.is_member() then raise exception 'sign in to block'; end if;
  select id into who from public.profiles where username = lower(p_username);
  if who is null or who = uid then raise exception 'cannot block'; end if;
  if p_on then
    insert into public.user_blocks (blocker, blocked) values (uid, who) on conflict do nothing;
    if to_regclass('public.follows') is not null then -- only there once the comments migration has run
      execute 'delete from public.follows where (follower = $1 and followee = $2) or (follower = $2 and followee = $1)' using uid, who;
    end if;
  else
    delete from public.user_blocks where blocker = uid and blocked = who;
  end if;
end $$;

create or replace function public.my_blocks() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(p.username order by b.at desc), '[]'::jsonb)
  from public.user_blocks b join public.profiles p on p.id = b.blocked
  where b.blocker = auth.uid() and p.username is not null
$$;

/* ---------- what people see: the public functions, now minus what's down, blocked or reported ---------- */

-- A deck taken down by a moderator stops opening for everyone but its owner and moderators.
create or replace function public.shared_deck(p_id text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select data || jsonb_build_object('updated', extract(epoch from updated_at)::bigint * 1000)
  from public.shared_decks where id = p_id
    and (public.deck_down(user_id, deck_id) is distinct from 'moderator' or user_id = auth.uid() or public.is_moderator())
$$;

create or replace function public.my_share(p_deck_id text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', id, 'listed', listed, 'primer', primer, 'likes', likes, 'views', views, 'forks', forks,
    'down', public.deck_down(user_id, deck_id) is not null)
  from public.shared_decks where user_id = auth.uid() and deck_id = p_deck_id
$$;

create or replace function public.deck_page(p_id text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select (case when s.listed then
      jsonb_build_object('listed', true, 'primer', s.primer, 'likes', s.likes, 'views', s.views, 'forks', s.forks,
        'by', p.username, 'avatar', public.public_avatar(p.avatar_url),
        'liked', exists (select 1 from public.deck_likes l where l.share_id = s.id and l.user_id = auth.uid()),
        'blocked', public.is_blocked(auth.uid(), s.user_id),
        'mine', s.user_id = auth.uid())
    else jsonb_build_object('listed', false, 'mine', s.user_id = auth.uid()) end)
    || jsonb_build_object('safety', true)
    || case when public.is_moderator() then jsonb_build_object('mod', true, 'down', public.deck_down(s.user_id, s.deck_id) is not null) else '{}'::jsonb end
  from public.shared_decks s left join public.profiles p on p.id = s.user_id
  where s.id = p_id
    and (public.deck_down(s.user_id, s.deck_id) is distinct from 'moderator' or s.user_id = auth.uid() or public.is_moderator())
$$;

create or replace function public.browse_decks(p_commander text default null, p_sort text default 'top', p_limit int default 24, p_offset int default 0) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(public.deck_card(s, p) order by o.rn), '[]'::jsonb)
  from (
    select s.id, row_number() over (order by
      case when p_sort = 'new' then extract(epoch from s.listed_at) else s.likes * 4 + s.forks * 6 + s.views end desc,
      s.listed_at desc) rn
    from public.shared_decks s
    where s.listed and (p_commander is null or p_commander = '' or s.commanders @> array[lower(p_commander)])
      and not exists (select 1 from public.user_blocks b where b.blocker = auth.uid() and b.blocked = s.user_id)
      and not exists (select 1 from public.deck_reports r where r.user_id = auth.uid() and r.share_id = s.id)
    order by rn
    limit least(greatest(p_limit, 1), 60) offset greatest(p_offset, 0)
  ) o
  join public.shared_decks s on s.id = o.id
  left join public.profiles p on p.id = s.user_id
$$;

create or replace function public.browse_commanders(p_limit int default 24) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', name, 'decks', n) order by n desc, name), '[]'::jsonb)
  from (
    select s.data->'commanders'->>0 as name, count(*) n
    from public.shared_decks s where s.listed and s.data->'commanders'->>0 is not null
      and not exists (select 1 from public.user_blocks b where b.blocker = auth.uid() and b.blocked = s.user_id)
      and not exists (select 1 from public.deck_reports r where r.user_id = auth.uid() and r.share_id = s.id)
    group by 1 order by 2 desc, 1 limit least(greatest(p_limit, 1), 60)
  ) t
$$;

create or replace function public.my_liked_decks() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(public.deck_card(s, p) order by l.at desc), '[]'::jsonb)
  from public.deck_likes l join public.shared_decks s on s.id = l.share_id and s.listed
  left join public.profiles p on p.id = s.user_id
  where l.user_id = auth.uid()
    and not exists (select 1 from public.user_blocks b where b.blocker = auth.uid() and b.blocked = s.user_id)
    and not exists (select 1 from public.deck_reports r where r.user_id = auth.uid() and r.share_id = s.id)
$$;

-- A suspended builder's page is gone for everyone but them and moderators.
create or replace function public.public_profile(p_username text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'username', p.username, 'avatar', public.public_avatar(p.avatar_url),
    'joined', (extract(epoch from date_trunc('month', p.created_at)) * 1000)::bigint,
    'mine', p.id = auth.uid(),
    'safety', true, 'blocked', public.is_blocked(auth.uid(), p.id),
    'likes', coalesce((select sum(likes) from public.shared_decks where user_id = p.id and listed), 0),
    'decks', coalesce((select jsonb_agg(public.deck_card(s, p) order by s.likes desc, s.listed_at desc)
                       from public.shared_decks s where s.user_id = p.id and s.listed), '[]'::jsonb))
  from public.profiles p where p.username = lower(p_username)
    and (not exists (select 1 from public.suspended_users x where x.user_id = p.id) or p.id = auth.uid() or public.is_moderator())
$$;

/* ---------- moderators ---------- */

-- How many decks and builders have open reports. null = not a moderator.
create or replace function public.mod_open() returns int
language sql stable security definer set search_path = '' as $$
  select case when public.is_moderator() then
    ((select count(distinct share_id) from public.deck_reports where done_at is null)
    + (select count(distinct who) from public.builder_reports where done_at is null))::int end
$$;

-- Everything a moderator needs, newest report first. null = not a moderator.
create or replace function public.mod_reports() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_moderator() then return null; end if;
  return jsonb_build_object(
    'decks', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.data->'name', 'commanders', s.data->'commanders', 'primer', s.primer,
          'who', s.user_id, 'by', p.username, 'down', public.deck_down(s.user_id, s.deck_id) is not null, 'reports', r.list) order by r.last desc)
      from (select share_id, max(at) as last, jsonb_agg(jsonb_build_object('reason', reason, 'note', note, 'at', (extract(epoch from at) * 1000)::bigint) order by at desc) as list
            from public.deck_reports where done_at is null group by 1 order by 2 desc limit 100) r
      join public.shared_decks s on s.id = r.share_id left join public.profiles p on p.id = s.user_id), '[]'::jsonb),
    'builders', coalesce((select jsonb_agg(jsonb_build_object('who', p.id, 'by', p.username, 'avatar', public.public_avatar(p.avatar_url), 'reports', r.list) order by r.last desc)
      from (select who, max(at) as last, jsonb_agg(jsonb_build_object('reason', reason, 'note', note, 'at', (extract(epoch from at) * 1000)::bigint) order by at desc) as list
            from public.builder_reports where done_at is null group by 1 order by 2 desc limit 100) r
      join public.profiles p on p.id = r.who), '[]'::jsonb),
    'removed', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.data->'name', 'by', p.username) order by d.at desc)
      from public.deck_removals d join public.shared_decks s on s.user_id = d.user_id and s.deck_id = d.deck_id left join public.profiles p on p.id = d.user_id
      where not exists (select 1 from public.deck_reports r where r.share_id = s.id and r.done_at is null)), '[]'::jsonb),
    'suspended', coalesce((select jsonb_agg(jsonb_build_object('who', x.user_id, 'by', p.username) order by x.at desc)
      from public.suspended_users x join public.profiles p on p.id = x.user_id), '[]'::jsonb));
end $$;

-- Take a deck down, or keep it (which also brings it back). Closes its reports either way.
create or replace function public.mod_deck(p_id text, p_down boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.shared_decks;
begin
  if not public.is_moderator() then raise exception 'not allowed'; end if;
  select * into s from public.shared_decks where id = p_id;
  if s.id is null then return; end if; -- its owner deleted it
  if p_down then
    insert into public.deck_removals (user_id, deck_id, by) values (s.user_id, s.deck_id, 'moderator')
      on conflict (user_id, deck_id) do update set by = 'moderator', at = now();
    update public.shared_decks set listed = false where id = p_id;
  else
    delete from public.deck_removals where user_id = s.user_id and deck_id = s.deck_id;
    update public.shared_decks set kept_at = now(), listed = listed_at is not null where id = p_id;
  end if;
  update public.deck_reports set done_at = now() where share_id = p_id and done_at is null;
end $$;

-- Suspend a builder (page, decks, links and comments all stop showing), or keep them (which also ends a suspension).
create or replace function public.mod_builder(p_who uuid, p_suspend boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_moderator() then raise exception 'not allowed'; end if;
  if p_suspend then
    if exists (select 1 from public.moderators where user_id = p_who) then raise exception 'is a moderator'; end if;
    insert into public.suspended_users (user_id) values (p_who) on conflict do nothing;
    insert into public.muted_users (user_id) values (p_who) on conflict do nothing;
    update public.shared_decks set listed = false where user_id = p_who and listed;
    update public.deck_reports r set done_at = now() from public.shared_decks s where s.id = r.share_id and s.user_id = p_who and r.done_at is null;
  else
    delete from public.suspended_users where user_id = p_who;
    if found then
      delete from public.muted_users where user_id = p_who;
      update public.shared_decks set listed = true where user_id = p_who and listed_at is not null and not listed; -- ones taken down on their own stay down
    end if;
  end if;
  update public.builder_reports set done_at = now() where who = p_who and done_at is null;
end $$;

/* ---------- who can call what ---------- */

revoke all on function public.is_moderator(), public.is_blocked(uuid, uuid), public.deck_down(uuid, text), public.shared_decks_down() from public, anon, authenticated;
revoke all on function public.report_deck(text, text, text), public.report_builder(text, text, text), public.block_builder(text, boolean), public.my_blocks(),
  public.mod_open(), public.mod_reports(), public.mod_deck(text, boolean), public.mod_builder(uuid, boolean) from public, anon;
grant execute on function public.report_deck(text, text, text), public.report_builder(text, text, text), public.block_builder(text, boolean), public.my_blocks(),
  public.mod_open(), public.mod_reports(), public.mod_deck(text, boolean), public.mod_builder(uuid, boolean) to authenticated;
