-- Supabase Schema for IFP Smartboard Tracker (2026)
-- Run this in Supabase Dashboard -> SQL Editor

create table if not exists public.schools (
  npsn text primary key,
  region_slug text not null,
  region_name text not null,
  nama_sekolah text not null,
  bentuk text default '',
  status_sekolah text default '',
  kategori text default '',
  kecamatan text default '',
  desa_kelurahan text default '',
  alamat text default '',
  lintang double precision,
  bujur double precision,
  google_maps text default '',
  is_kemendikbud boolean not null default true,
  is_delivered boolean not null default false,
  has_shipment boolean not null default false,
  jumlah_resi integer not null default 0,
  daftar_resi text default '',
  tanggal_order text default '',
  waktu_terakhir text default '',
  status_terakhir text default '',
  lokasi_terakhir text default '',
  last_checked_at timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists idx_schools_region_delivered
  on public.schools (region_slug, is_delivered);

create index if not exists idx_schools_region_shipment
  on public.schools (region_slug, has_shipment);

create index if not exists idx_schools_region_kecamatan
  on public.schools (region_slug, kecamatan);

create table if not exists public.shipments (
  no_resi text primary key,
  npsn text not null references public.schools(npsn) on delete cascade,
  region_slug text not null,
  tanggal_order text default '',
  penerima_sartrans text default '',
  waktu_terakhir text default '',
  status_terakhir text default '',
  lokasi_terakhir text default '',
  total_event integer not null default 0,
  alamat_sartrans text default '',
  is_delivered boolean not null default false,
  updated_at timestamptz not null default now()
);

create index if not exists idx_shipments_region
  on public.shipments (region_slug);

create index if not exists idx_shipments_npsn
  on public.shipments (npsn);

create table if not exists public.tracking_jobs (
  id uuid primary key default gen_random_uuid(),
  region_slug text not null,
  status text not null default 'running',
  total_pending integer not null default 0,
  processed_count integer not null default 0,
  found_count integer not null default 0,
  newly_delivered integer not null default 0,
  message text default '',
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

-- Enable Row Level Security (public read-only, server service_role writes)
alter table public.schools enable row level security;
alter table public.shipments enable row level security;
alter table public.tracking_jobs enable row level security;

drop policy if exists "Public read schools" on public.schools;
create policy "Public read schools" on public.schools for select using (true);

drop policy if exists "Public read shipments" on public.shipments;
create policy "Public read shipments" on public.shipments for select using (true);

drop policy if exists "Public read tracking_jobs" on public.tracking_jobs;
create policy "Public read tracking_jobs" on public.tracking_jobs for select using (true);

create table if not exists public.tracking_changes (
  id uuid primary key default gen_random_uuid(),
  batch_id text not null,
  region_slug text not null,
  region_name text not null,
  npsn text not null,
  nama_sekolah text not null,
  kecamatan text default '',
  change_type text not null,
  jumlah_unit integer not null default 0,
  old_status text default '',
  new_status text not null,
  old_lokasi text default '',
  new_lokasi text default '',
  waktu_terakhir text default '',
  source text not null default 'trigger',
  created_at timestamptz not null default now()
);

create index if not exists idx_tracking_changes_created
  on public.tracking_changes (created_at desc);

create index if not exists idx_tracking_changes_region_created
  on public.tracking_changes (region_slug, created_at desc);

alter table public.tracking_changes enable row level security;

drop policy if exists "Public read tracking_changes" on public.tracking_changes;
create policy "Public read tracking_changes" on public.tracking_changes for select using (true);

-- Fast RPC for region summary cards (avoids fetching 21k rows to client)
create or replace function public.get_region_summaries()
returns table (
  region_slug text,
  region_name text,
  total_schools bigint,
  active_schools bigint,
  delivered_schools bigint,
  in_transit_schools bigint,
  pending_check_schools bigint,
  total_resi bigint,
  delivered_units bigint,
  in_transit_units bigint,
  last_updated timestamptz
)
language sql
stable
as $$
  select
    s.region_slug,
    max(s.region_name) as region_name,
    count(*)::bigint as total_schools,
    count(*) filter (where s.has_shipment)::bigint as active_schools,
    count(*) filter (where s.is_delivered)::bigint as delivered_schools,
    count(*) filter (where s.has_shipment and not s.is_delivered)::bigint as in_transit_schools,
    count(*) filter (where not s.is_delivered)::bigint as pending_check_schools,
    coalesce(sum(s.jumlah_resi), 0)::bigint as total_resi,
    coalesce(sum(s.jumlah_resi) filter (where s.is_delivered), 0)::bigint as delivered_units,
    coalesce(sum(s.jumlah_resi) filter (where s.has_shipment and not s.is_delivered), 0)::bigint as in_transit_units,
    max(s.updated_at) as last_updated
  from public.schools s
  where s.is_kemendikbud = true
  group by s.region_slug
  order by max(s.region_name);
$$;
