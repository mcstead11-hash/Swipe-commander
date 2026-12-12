-- Usernames (Matt 2026-12-12): unique, changeable @handles. Applied as migration "usernames".
alter table public.profiles add column if not exists username text
  check (username ~ '^[a-z0-9_]{3,20}$');
create unique index if not exists profiles_username_key on public.profiles (username);
grant update (username) on public.profiles to authenticated;

-- Free = well formed, not reserved, not used by anyone else (your own name counts as free).
create or replace function public.username_available(name text)
 returns boolean language sql stable security definer set search_path to ''
as $function$
  select lower(name) ~ '^[a-z0-9_]{3,20}$'
    and lower(name) not in ('admin','administrator','swipeforge','support','root','moderator','mod','help','official','staff','null','undefined','me','system','wizards','wotc')
    and not exists (select 1 from public.profiles p where p.username = lower(name) and p.id is distinct from auth.uid())
$function$;

-- New accounts keep the username picked in Create Account (sent as sign-up metadata) when it's still free.
create or replace function public.handle_new_user()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
declare wanted text := lower(new.raw_user_meta_data->>'username');
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (new.id,
    left(coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', new.raw_user_meta_data->'custom_claims'->>'global_name'), 40),
    new.raw_user_meta_data->>'avatar_url');
  if wanted is not null and public.username_available(wanted) then
    begin
      update public.profiles set username = wanted where id = new.id;
    exception when unique_violation or check_violation then null;
    end;
  end if;
  return new;
end $function$;
