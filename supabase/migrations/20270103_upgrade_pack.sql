-- ============================================================
-- GEROOBAG — Upgrade Pack Migration
-- 1. Verifikasi serah terima ping (checkin_code + verified_at)
-- 2. Dynamic multi-city traffic_zones (replace hardcoded Semarang array)
-- 3. Web Push subscriptions (PWA background alerts)
-- Idempotent.
-- ============================================================

-- 1. Pings verification columns
alter table public.pings add column if not exists checkin_code text;
alter table public.pings add column if not exists verified_at timestamptz;

-- 2. Dynamic multi-city traffic zones
create table if not exists public.traffic_zones (
  id text primary key,
  city text not null default 'semarang',
  label text not null,
  lat double precision not null,
  lng double precision not null,
  prior_pagi integer not null default 50 check (prior_pagi between 0 and 100),
  prior_siang integer not null default 70 check (prior_siang between 0 and 100),
  prior_sore integer not null default 80 check (prior_sore between 0 and 100),
  prior_malam integer not null default 65 check (prior_malam between 0 and 100),
  context_note text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_traffic_zones_city_active
  on public.traffic_zones (city, is_active);

alter table public.traffic_zones enable row level security;

drop policy if exists "Anyone can view active traffic zones" on public.traffic_zones;
create policy "Anyone can view active traffic zones"
  on public.traffic_zones for select
  using (is_active = true);

-- Seed 7 Semarang default traffic zones (idempotent)
insert into public.traffic_zones
  (id, city, label, lat, lng, prior_pagi, prior_siang, prior_sore, prior_malam, context_note, is_active)
values
  ('udinus', 'semarang', 'UDINUS / Imam Bonjol', -6.9826, 110.4092, 62, 88, 80, 55, 'Ramai mahasiswa & jam kuliah', true),
  ('tugu_muda', 'semarang', 'Tugu Muda', -6.9840, 110.4105, 55, 68, 82, 76, 'Simpul wisata & lintas kota', true),
  ('pandanaran', 'semarang', 'Jl. Pandanaran', -6.9852, 110.4135, 58, 90, 85, 72, 'Koridor perkantoran & oleh-oleh', true),
  ('pemuda', 'semarang', 'Jl. Pemuda', -6.9794, 110.4153, 60, 86, 74, 58, 'Area bisnis & perkantoran', true),
  ('simpang_lima', 'semarang', 'Simpang Lima', -6.9896, 110.4227, 50, 74, 94, 96, 'Pusat keramaian sore–malam', true),
  ('pleburan', 'semarang', 'Pleburan', -6.9942, 110.4205, 54, 82, 90, 84, 'Kawasan kos & kuliner malam', true),
  ('tembalang', 'semarang', 'Sekaran / Tembalang', -7.0505, 110.4390, 60, 84, 88, 78, 'Kawasan kampus selatan', true)
on conflict (id) do nothing;

-- 3. Web Push subscriptions (PWA background alerts)
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_push_subscriptions_user
  on public.push_subscriptions (user_id);

drop trigger if exists trg_push_subscriptions_updated_at on public.push_subscriptions;
create trigger trg_push_subscriptions_updated_at
  before update on public.push_subscriptions
  for each row execute procedure public.set_updated_at();

alter table public.push_subscriptions enable row level security;

drop policy if exists "Users view own push subscriptions" on public.push_subscriptions;
create policy "Users view own push subscriptions"
  on public.push_subscriptions for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users insert own push subscriptions" on public.push_subscriptions;
create policy "Users insert own push subscriptions"
  on public.push_subscriptions for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users update own push subscriptions" on public.push_subscriptions;
create policy "Users update own push subscriptions"
  on public.push_subscriptions for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users delete own push subscriptions" on public.push_subscriptions;
create policy "Users delete own push subscriptions"
  on public.push_subscriptions for delete
  to authenticated
  using ((select auth.uid()) = user_id);
