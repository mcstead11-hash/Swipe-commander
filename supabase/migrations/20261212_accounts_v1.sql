-- Applied to Supabase project "swipeforge" (dedbpjqrmpbtzoggmtdp) on 2026-12-12. Kept here as the record.
-- Every table is locked to its owner by row-level security; the app only holds the publishable key.

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text check (char_length(display_name) <= 40),
  avatar_url text,
  tier text not null default 'free' check (tier in ('free','supporter')), -- users can't change this
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
create policy "own profile read" on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy "own profile update" on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
revoke insert, update, delete on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, avatar_url) on public.profiles to authenticated;

-- One row per deck (data = the app's Deck JSON); deleted decks keep a tombstone so other devices drop them.
create table public.decks (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null check (char_length(id) <= 64),
  data jsonb,
  updated_at bigint not null,
  deleted_at bigint,
  synced_at timestamptz not null default now(),
  primary key (user_id, id)
);
alter table public.decks enable row level security;
create policy "own decks" on public.decks for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create index decks_user_synced on public.decks (user_id, synced_at);

-- Favorites, packages, baseline and settings as one blob.
create table public.user_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null,
  saved_at bigint not null,
  synced_at timestamptz not null default now()
);
alter table public.user_state enable row level security;
create policy "own state" on public.user_state for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create or replace function public.touch_synced_at() returns trigger language plpgsql set search_path = '' as $$
begin new.synced_at := now(); return new; end $$;
create trigger decks_touch before insert or update on public.decks for each row execute function public.touch_synced_at();
create trigger state_touch before insert or update on public.user_state for each row execute function public.touch_synced_at();

create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (new.id,
    left(coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', new.raw_user_meta_data->'custom_claims'->>'global_name'), 40),
    new.raw_user_meta_data->>'avatar_url');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- Profile > Advanced > Delete Account. Deletes only the caller (advisor warning about this is expected).
create or replace function public.delete_my_account() returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.touch_synced_at() from public, anon, authenticated;

-- Keep-alive: .github/workflows/keepalive.yml calls this every 3 days so the free project never pauses.
create or replace function public.ping() returns int language sql stable security invoker set search_path = '' as $$ select 1 $$;
grant execute on function public.ping() to anon, authenticated;

-- Profile pictures (2026-12-12): public read, owner-only write in avatars/<uid>/.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 262144, array['image/webp','image/jpeg','image/png'])
on conflict (id) do nothing;
create policy "avatar insert own" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatar update own" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatar delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatar read own" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
