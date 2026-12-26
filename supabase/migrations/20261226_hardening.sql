-- Applied to project "swipeforge" (dedbpjqrmpbtzoggmtdp) on 2026-12-26. Kept here as the record.
-- SwipeForge database hardening (security check, 2026-12-25). Safe to run more than once.

/* 1. One malformed published deck could make Browse and profiles fail for everyone: count only real numbers. */
create or replace function public.deck_card(s public.shared_decks, p public.profiles) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', s.id, 'name', s.data->'name', 'commanders', s.data->'commanders', 'bracket', s.data->'bracket',
    'format', s.data->'format', 'themes', s.data->'themes',
    'count', coalesce((select sum(case when c->>1 ~ '^[0-9]{1,3}$' then (c->>1)::int else 0 end) from jsonb_array_elements(case when jsonb_typeof(s.data->'cards') = 'array' then s.data->'cards' else '[]'::jsonb end) c), 0)
             + coalesce(jsonb_array_length(case when jsonb_typeof(s.data->'commanders') = 'array' then s.data->'commanders' else '[]'::jsonb end), 0),
    'likes', s.likes, 'views', s.views, 'forks', s.forks, 'primer', s.primer is not null and s.primer <> '',
    'updated', (extract(epoch from s.updated_at) * 1000)::bigint,
    'by', p.username, 'avatar', public.public_avatar(p.avatar_url))
$$;

/* 2. Public pictures: only files in this project's own avatars bucket. */
create or replace function public.public_avatar(url text) returns text language sql immutable set search_path = '' as $$
  select case when url ~ '^https://dedbpjqrmpbtzoggmtdp\.supabase\.co/storage/v1/object/public/avatars/[0-9a-f-]{36}/avatar\.webp(\?v=[0-9]+)?$' then url end
$$;

/* 3. Reserved names hold however the name is saved, not only when the app asks first. */
alter table public.profiles drop constraint if exists profiles_username_reserved;
alter table public.profiles add constraint profiles_username_reserved check (username not in
  ('admin','administrator','swipeforge','support','root','moderator','mod','help','official','staff','null','undefined','me','system','wizards','wotc'));

/* 4. Storage: one picture per account, at the one path the app uses. */
drop policy if exists "avatar insert own" on storage.objects;
create policy "avatar insert own" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and name = (select auth.uid())::text || '/avatar.webp');
drop policy if exists "avatar update own" on storage.objects;
create policy "avatar update own" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'avatars' and name = (select auth.uid())::text || '/avatar.webp');

/* 5. How much one account can save (stored size). Guests get less than real accounts. */
create or replace function public.limit_decks() returns trigger language plpgsql security definer set search_path = '' as $$
declare rows int; bytes bigint; guest boolean := coalesce((auth.jwt()->>'is_anonymous')::boolean, false);
begin
  if octet_length(new.data::text) > 2000000 then raise exception 'deck too big'; end if;
  select count(*), coalesce(sum(pg_column_size(data)), 0) into rows, bytes from public.decks where user_id = new.user_id and id <> new.id;
  if rows >= (case when guest then 500 else 2000 end) or (new.data is not null and bytes >= (case when guest then 10000000 else 50000000 end)) then
    raise exception 'too much saved';
  end if;
  return new;
end $$;
drop trigger if exists decks_limit on public.decks;
create trigger decks_limit before insert or update on public.decks for each row execute function public.limit_decks();

create or replace function public.limit_state() returns trigger language plpgsql set search_path = '' as $$
begin
  if octet_length(new.data::text) > 8000000 then raise exception 'too much saved'; end if;
  return new;
end $$;
drop trigger if exists state_limit on public.user_state;
create trigger state_limit before insert or update on public.user_state for each row execute function public.limit_state();

/* 6. Activity and error logs: a flood from one account is dropped quietly, and made-up dates or values can't skew Insights. */
create index if not exists events_user_recent on public.events (user_id, received_at);
create index if not exists app_errors_user_recent on public.app_errors (user_id, received_at);
create or replace function public.limit_events() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from (select 1 from public.events where user_id = new.user_id and received_at > now() - interval '1 hour' limit 5000) x) >= 5000 then return null; end if;
  if new.at > now() + interval '1 day' or new.at < now() - interval '60 days' then new.at := now(); end if;
  if jsonb_typeof(new.data) <> 'object' then new.data := null; end if;
  if new.data ? 'size' and new.data->>'size' !~ '^[0-9]{1,4}$' then new.data := new.data - 'size'; end if;
  if new.data ? 'strong' and jsonb_typeof(new.data->'strong') <> 'boolean' then new.data := new.data - 'strong'; end if;
  return new;
end $$;
drop trigger if exists events_limit on public.events;
create trigger events_limit before insert on public.events for each row execute function public.limit_events();

create or replace function public.limit_errors() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from (select 1 from public.app_errors where user_id = new.user_id and received_at > now() - interval '1 hour' limit 200) x) >= 200 then return null; end if;
  if new.at > now() + interval '1 day' or new.at < now() - interval '60 days' then new.at := now(); end if;
  return new;
end $$;
drop trigger if exists app_errors_limit on public.app_errors;
create trigger app_errors_limit before insert on public.app_errors for each row execute function public.limit_errors();

/* 7. Card cache: anyone can ask for pages, so cap how many copies are kept. Known pages still refresh. */
create or replace function public.limit_cache() returns trigger language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.source_cache where key = new.key) and (select count(*) from public.source_cache) >= 2000 then return null; end if;
  return new;
end $$;
drop trigger if exists source_cache_limit on public.source_cache;
create trigger source_cache_limit before insert on public.source_cache for each row execute function public.limit_cache();

/* 8. Leftover default permissions nobody needs (emptying a table ignores the per-user rules). */
revoke all on public.profiles, public.decks, public.user_state from anon;
revoke truncate, references, trigger on public.profiles, public.decks, public.user_state from authenticated;

revoke all on function public.deck_card(public.shared_decks, public.profiles), public.public_avatar(text), public.limit_decks(), public.limit_state(),
  public.limit_events(), public.limit_errors(), public.limit_cache() from public, anon, authenticated;
