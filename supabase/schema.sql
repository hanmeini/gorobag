-- ============================================================
-- GEROOBAG — COMPLETE POSTGRESQL SCHEMA, RLS & REALTIME
-- Run once in Supabase SQL Editor
-- ============================================================

create extension if not exists "pgcrypto";

-- 1. PROFILES (1 Auth System, 2 Roles: buyer & vendor)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  role text not null check (role in ('buyer', 'vendor')) default 'buyer',
  phone text,
  trust_score integer not null default 100 check (trust_score >= 0 and trust_score <= 100),
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

-- 2. VENDORS (Gerobak Keliling)
create table if not exists public.vendors (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid unique references public.profiles(id) on delete cascade,
  cart_name text not null,
  category text not null check (category in ('bakso', 'siomay', 'mie_ayam', 'tahu_bulat', 'minuman', 'lainnya')),
  story_bio text default '',
  is_online boolean not null default false,
  stock_status text not null check (stock_status in ('abundant', 'low', 'sold_out')) default 'abundant',
  current_lat double precision not null default -6.9826,
  current_lng double precision not null default 110.4092,
  demo_step_index integer not null default 0,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_vendors_active on public.vendors (is_online, stock_status);
create index if not exists idx_vendors_category on public.vendors (category);

-- 3. VENDOR MENUS
create table if not exists public.vendor_menus (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.vendors(id) on delete cascade,
  item_name text not null,
  price integer not null check (price >= 0),
  is_available boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_vendor_menus_vendor on public.vendor_menus (vendor_id);

-- 4. PINGS (1-Tap Panggil / Tahan Gerobak)
create table if not exists public.pings (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references public.profiles(id) on delete cascade,
  vendor_id uuid not null references public.vendors(id) on delete cascade,
  buyer_lat double precision not null,
  buyer_lng double precision not null,
  distance_meters integer not null check (distance_meters >= 0),
  items_json jsonb not null default '[]'::jsonb,
  estimated_total integer not null default 0 check (estimated_total >= 0),
  note_preset text not null default 'Tunggu depan gang',
  status text not null check (status in ('pending', 'accepted', 'rejected', 'completed', 'expired')) default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_pings_vendor_status on public.pings (vendor_id, status, created_at desc);
create index if not exists idx_pings_buyer_created on public.pings (buyer_id, created_at desc);

-- 5. DEMAND REQUESTS ("Lagi Pengen" -> Demand Heatmap)
create table if not exists public.demand_requests (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references public.profiles(id) on delete cascade,
  category text not null check (category in ('bakso', 'siomay', 'mie_ayam', 'tahu_bulat', 'minuman', 'lainnya')),
  lat double precision not null,
  lng double precision not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '2 hours')
);

create index if not exists idx_demand_active on public.demand_requests (category, expires_at);

-- 6. GEOFENCE ALERTS (Radar Peringatan Radius Pembeli)
create table if not exists public.geofence_alerts (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references public.profiles(id) on delete cascade,
  category text not null check (category in ('bakso', 'siomay', 'mie_ayam', 'tahu_bulat', 'minuman', 'lainnya')),
  target_lat double precision not null,
  target_lng double precision not null,
  radius_meters integer not null default 400 check (radius_meters between 100 and 1500),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_geofence_buyer on public.geofence_alerts (buyer_id, is_active);

-- 7. REVIEWS (Ulasan Cepat Pasca Transaksi)
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  ping_id uuid not null unique references public.pings(id) on delete cascade,
  vendor_id uuid not null references public.vendors(id) on delete cascade,
  buyer_id uuid not null references public.profiles(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  quick_tags text[] not null default '{}',
  created_at timestamptz not null default now()
);

create index if not exists idx_reviews_vendor on public.reviews (vendor_id);

-- ============================================================
-- TRIGGER: Auto-create Profile (and Vendor row if role=vendor) on Auth Signup
-- ============================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := coalesce(new.raw_user_meta_data->>'role', 'buyer');
  v_name text := coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1));
  v_is_demo boolean := coalesce((new.raw_user_meta_data->>'is_demo')::boolean, false);
  v_cart_name text := coalesce(new.raw_user_meta_data->>'cart_name', 'Gerobak ' || v_name);
  v_category text := coalesce(new.raw_user_meta_data->>'category', 'bakso');
begin
  if v_role not in ('buyer', 'vendor') then
    v_role := 'buyer';
  end if;

  if v_category not in ('bakso', 'siomay', 'mie_ayam', 'tahu_bulat', 'minuman', 'lainnya') then
    v_category := 'lainnya';
  end if;

  insert into public.profiles (id, full_name, role, is_demo)
  values (new.id, v_name, v_role, v_is_demo)
  on conflict (id) do nothing;

  if v_role = 'vendor' then
    insert into public.vendors (owner_id, cart_name, category)
    values (new.id, v_cart_name, v_category)
    on conflict (owner_id) do nothing;
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Auto-update updated_at on pings
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_pings_updated_at on public.pings;
create trigger trg_pings_updated_at
  before update on public.pings
  for each row execute procedure public.set_updated_at();

-- ============================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================
alter table public.profiles enable row level security;
alter table public.vendors enable row level security;
alter table public.vendor_menus enable row level security;
alter table public.pings enable row level security;
alter table public.demand_requests enable row level security;
alter table public.geofence_alerts enable row level security;
alter table public.reviews enable row level security;

-- PROFILES
create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id);

create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id);

-- VENDORS (Public read for map; owner write)
create policy "Anyone can view vendors"
  on public.vendors for select
  using (true);

create policy "Vendor owner can update own cart"
  on public.vendors for update
  using (auth.uid() = owner_id);

create policy "Vendor owner can insert own cart"
  on public.vendors for insert
  with check (auth.uid() = owner_id);

-- VENDOR MENUS (Public read; owner write)
create policy "Anyone can view vendor menus"
  on public.vendor_menus for select
  using (true);

create policy "Vendor owner manages own menus"
  on public.vendor_menus for all
  using (
    exists (
      select 1 from public.vendors v
      where v.id = vendor_id and v.owner_id = auth.uid()
    )
  );

-- PINGS (Only buyer or target vendor can read/update)
create policy "Buyer or target vendor can view pings"
  on public.pings for select
  using (
    auth.uid() = buyer_id
    or exists (
      select 1 from public.vendors v
      where v.id = vendor_id and v.owner_id = auth.uid()
    )
  );

create policy "Authenticated buyer can create ping"
  on public.pings for insert
  with check (auth.uid() = buyer_id);

create policy "Buyer or target vendor can update ping"
  on public.pings for update
  using (
    auth.uid() = buyer_id
    or exists (
      select 1 from public.vendors v
      where v.id = vendor_id and v.owner_id = auth.uid()
    )
  );

-- DEMAND REQUESTS (Strict privacy: direct client SELECT only own rows;
-- anonymized aggregate heatmap is served via /api/demand using server admin client)
create policy "Buyer can insert own demand request"
  on public.demand_requests for insert
  with check (auth.uid() = buyer_id);

create policy "Buyer can view own demand requests"
  on public.demand_requests for select
  using (auth.uid() = buyer_id);

-- GEOFENCE ALERTS
create policy "Buyer manages own geofence alerts"
  on public.geofence_alerts for all
  using (auth.uid() = buyer_id)
  with check (auth.uid() = buyer_id);

-- REVIEWS
create policy "Anyone can read reviews"
  on public.reviews for select
  using (true);

create policy "Buyer can create review for own completed ping"
  on public.reviews for insert
  with check (
    auth.uid() = buyer_id
    and exists (
      select 1 from public.pings p
      where p.id = ping_id and p.buyer_id = auth.uid() and p.status = 'completed'
    )
  );

-- ============================================================
-- ENABLE SUPABASE REALTIME FOR LIVE TRACKING & PINGS
-- ============================================================
alter publication supabase_realtime add table public.vendors;
alter publication supabase_realtime add table public.pings;

-- ============================================================
-- PATUNGAN TITIK KUMPUL + pisah titik temu/catatan pesanan
-- (sama dengan supabase/migrations/20270102_patungan.sql)
-- ============================================================
alter table public.pings add column if not exists meeting_point text;
alter table public.pings add column if not exists order_note text;

create table if not exists public.group_orders (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.vendors(id) on delete cascade,
  title text not null default '',
  meeting_point text not null check (char_length(meeting_point) between 3 and 120),
  meeting_lat double precision not null,
  meeting_lng double precision not null,
  min_participants integer not null default 3 check (min_participants between 2 and 20),
  max_participants integer not null default 20 check (max_participants between 2 and 50),
  min_total_amount integer not null default 0 check (min_total_amount between 0 and 1000000),
  deadline timestamptz not null,
  status text not null default 'open'
    check (status in ('open', 'reached', 'failed', 'cancelled', 'completed')),
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  check (max_participants >= min_participants)
);
create index if not exists idx_group_orders_open on public.group_orders (status, deadline);
create index if not exists idx_group_orders_vendor on public.group_orders (vendor_id, created_at desc);
create unique index if not exists uq_group_orders_one_active_per_vendor
  on public.group_orders (vendor_id) where status in ('open', 'reached');

create table if not exists public.group_order_members (
  id uuid primary key default gen_random_uuid(),
  group_order_id uuid not null references public.group_orders(id) on delete cascade,
  buyer_id uuid not null references public.profiles(id) on delete cascade,
  items_json jsonb not null default '[]'::jsonb,
  amount integer not null default 0 check (amount >= 0),
  status text not null default 'joined' check (status in ('joined', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (group_order_id, buyer_id)
);
create index if not exists idx_group_members_order on public.group_order_members (group_order_id, status);
create index if not exists idx_group_members_buyer on public.group_order_members (buyer_id, status, created_at desc);
drop trigger if exists trg_group_members_updated_at on public.group_order_members;
create trigger trg_group_members_updated_at
  before update on public.group_order_members
  for each row execute procedure public.set_updated_at();

alter table public.group_orders enable row level security;
alter table public.group_order_members enable row level security;
drop policy if exists "Anyone can view group orders" on public.group_orders;
create policy "Anyone can view group orders" on public.group_orders for select using (true);
drop policy if exists "Vendor owner creates own group orders" on public.group_orders;
create policy "Vendor owner creates own group orders" on public.group_orders for insert
  with check (exists (select 1 from public.vendors v where v.id = vendor_id and v.owner_id = auth.uid()));
drop policy if exists "Vendor owner updates own group orders" on public.group_orders;
create policy "Vendor owner updates own group orders" on public.group_orders for update
  using (exists (select 1 from public.vendors v where v.id = vendor_id and v.owner_id = auth.uid()));
drop policy if exists "Buyer or vendor owner can view group members" on public.group_order_members;
create policy "Buyer or vendor owner can view group members" on public.group_order_members for select
  using (auth.uid() = buyer_id or exists (
    select 1 from public.group_orders g join public.vendors v on v.id = g.vendor_id
    where g.id = group_order_id and v.owner_id = auth.uid()));
drop policy if exists "Buyer joins as self" on public.group_order_members;
create policy "Buyer joins as self" on public.group_order_members for insert
  with check (auth.uid() = buyer_id);
drop policy if exists "Buyer updates own slot" on public.group_order_members;
create policy "Buyer updates own slot" on public.group_order_members for update
  using (auth.uid() = buyer_id) with check (auth.uid() = buyer_id);
