-- Reliability (Matt 2026-12-14): error reports from the app + our own copy of card-site answers.

-- 1. Error reports: crashes, uncaught errors, loads that hang, card sites that fail (src/engine/errorLog.ts).
-- Insert-only for users (guests included), like public.events; only the owner reads them.
create table public.app_errors (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  at timestamptz not null default now(),          -- device time
  received_at timestamptz not null default now(), -- server time
  kind text not null check (kind in ('crash','error','stuck','source')),
  message text not null check (char_length(message) <= 300),
  place text check (char_length(place) <= 120),
  version text check (char_length(version) <= 40),
  device text check (char_length(device) <= 40),
  browser text check (char_length(browser) <= 40),
  online boolean,
  data jsonb check (pg_column_size(data) <= 1024)
);
alter table public.app_errors enable row level security;
create policy "insert own errors" on public.app_errors for insert to authenticated with check ((select auth.uid()) = user_id);
revoke all on public.app_errors from anon, authenticated;
grant insert (user_id, at, kind, message, place, version, device, browser, online, data) on public.app_errors to authenticated;
create index app_errors_at on public.app_errors (at);

-- Admin views next to the other insights (schema not exposed to the API).
-- Each distinct problem in the last 30 days, newest first.
create view insights.errors as
select kind, message, count(*) as times, count(distinct user_id) as people, min(at) as first_seen, max(at) as last_seen,
  (array_agg(version order by at desc))[1] as latest_version, (array_agg(place order by at desc))[1] as last_place,
  (array_agg(device || ' / ' || browser order by at desc))[1] as last_device
from public.app_errors where at > now() - interval '30 days' group by 1, 2 order by last_seen desc;
-- Problems per day by kind.
create view insights.errors_daily as
select at::date as day, kind, count(*) as times, count(distinct user_id) as people from public.app_errors group by 1, 2 order by 1 desc, 3 desc;
-- The last 200 reports in full.
create view insights.errors_recent as
select at, kind, message, place, version, device, browser, online, data from public.app_errors order by at desc limit 200;

-- 2. Card-site cache: EDHREC pages and Scryfall searches, read and written only by the card-cache
-- edge function (service role). No API grants, no policies.
create table public.source_cache (
  key text primary key check (char_length(key) <= 1200),
  body jsonb not null,
  fetched_at timestamptz not null default now()
);
alter table public.source_cache enable row level security;
revoke all on public.source_cache from anon, authenticated;

-- The most-built commanders, for the function's daily warm-up. Service role only.
create or replace function public.card_cache_warm_list(n int default 60) returns table (commander text)
language sql stable security definer set search_path = '' as $$
  select c.commander from insights.commanders c where c.commander is not null limit least(greatest(n, 0), 200)
$$;
revoke all on function public.card_cache_warm_list(int) from public, anon, authenticated;
grant execute on function public.card_cache_warm_list(int) to service_role;

-- 3. Housekeeping: error reports kept 90 days, cache copies 30 days.
select cron.schedule('reliability-trim', '17 4 * * *',
  $$delete from public.app_errors where at < now() - interval '90 days'; delete from public.source_cache where fetched_at < now() - interval '30 days';$$);
