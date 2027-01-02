-- ============================================================
-- GEROOBAG — Patungan titik kumpul (group order) + pisah
-- titik temu / catatan pesanan pada pings.
-- Jalankan sekali di Supabase SQL Editor. Idempotent.
-- ============================================================

-- 1. Pings: titik temu dan catatan pesanan dipisah.
--    note_preset lama tetap dipertahankan sebagai gabungan
--    untuk kompatibilitas tampilan/TTS versi lama.
alter table public.pings add column if not exists meeting_point text;
alter table public.pings add column if not exists order_note text;

-- 2. Patungan yang dibuka pedagang di satu titik kumpul.
--    Pembeli sekitar bergabung dengan pesanannya masing-masing;
--    patungan "tercapai" bila target peserta DAN target nominal
--    terpenuhi sebelum batas waktu. Bayar di tempat saat kumpul,
--    tidak ada pembayaran online/escrow.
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

create index if not exists idx_group_orders_open
  on public.group_orders (status, deadline);
create index if not exists idx_group_orders_vendor
  on public.group_orders (vendor_id, created_at desc);

-- Satu pedagang hanya boleh punya satu patungan terbuka/tercapai.
create unique index if not exists uq_group_orders_one_active_per_vendor
  on public.group_orders (vendor_id)
  where status in ('open', 'reached');

-- 3. Peserta patungan. Satu akun = satu slot per patungan
--    (unique di bawah), harga dihitung server dari vendor_menus.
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

create index if not exists idx_group_members_order
  on public.group_order_members (group_order_id, status);
create index if not exists idx_group_members_buyer
  on public.group_order_members (buyer_id, status, created_at desc);

drop trigger if exists trg_group_members_updated_at on public.group_order_members;
create trigger trg_group_members_updated_at
  before update on public.group_order_members
  for each row execute procedure public.set_updated_at();

-- ============================================================
-- RLS
-- ============================================================
alter table public.group_orders enable row level security;
alter table public.group_order_members enable row level security;

-- Patungan boleh dilihat siapa saja (info publik titik kumpul),
-- hanya pemilik gerobak yang boleh membuat/mengubah miliknya.
drop policy if exists "Anyone can view group orders" on public.group_orders;
create policy "Anyone can view group orders"
  on public.group_orders for select using (true);

drop policy if exists "Vendor owner creates own group orders" on public.group_orders;
create policy "Vendor owner creates own group orders"
  on public.group_orders for insert
  with check (exists (
    select 1 from public.vendors v
    where v.id = vendor_id and v.owner_id = auth.uid()
  ));

drop policy if exists "Vendor owner updates own group orders" on public.group_orders;
create policy "Vendor owner updates own group orders"
  on public.group_orders for update
  using (exists (
    select 1 from public.vendors v
    where v.id = vendor_id and v.owner_id = auth.uid()
  ));

-- Peserta: pembeli hanya melihat/mengubah slotnya sendiri;
-- pedagang pemilik patungan melihat daftar pesertanya.
-- Agregat publik (jumlah peserta/total) disajikan API server
-- tanpa mengekspos identitas peserta lain.
drop policy if exists "Buyer or vendor owner can view group members" on public.group_order_members;
create policy "Buyer or vendor owner can view group members"
  on public.group_order_members for select
  using (
    auth.uid() = buyer_id
    or exists (
      select 1 from public.group_orders g
      join public.vendors v on v.id = g.vendor_id
      where g.id = group_order_id and v.owner_id = auth.uid()
    )
  );

drop policy if exists "Buyer joins as self" on public.group_order_members;
create policy "Buyer joins as self"
  on public.group_order_members for insert
  with check (auth.uid() = buyer_id);

drop policy if exists "Buyer updates own slot" on public.group_order_members;
create policy "Buyer updates own slot"
  on public.group_order_members for update
  using (auth.uid() = buyer_id)
  with check (auth.uid() = buyer_id);

-- Realtime opsional untuk progres patungan.
do $$
begin
  alter publication supabase_realtime add table public.group_orders;
exception when duplicate_object then null;
end $$;
