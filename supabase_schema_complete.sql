-- Run this in Supabase SQL Editor (Database → SQL Editor → New query)
-- Or paste into: https://app.supabase.com/dashboard/project/<your-project>/sql
-- Complete schema for BMARPC BNCC Air Wing with all 4 tables, RLS, and service role access

-- ──────────────────────────────────────────────
-- 1. cadets table
-- ──────────────────────────────────────────────
create table if not exists public.cadets (
  id            bigint generated always as identity primary key,
  name          text not null,
  cadet_no      text not null unique,
  password_hash text not null,
  roll_sec      text default '',
  batch         text default '',
  rank          text default 'Cadet',
  shift         text default 'EV',
  nationality   text default 'Bangladeshi',
  sex           text default 'Male',
  photo_url     text default '',
  attendance    jsonb default '[]',
  is_admin      boolean default false,
  created_at    timestamptz default now(),
  last_updated  timestamptz default now()
);

alter table public.cadets enable row level security;

-- Allow anonymous/authenticated users to read cadets (for login)
create policy "allow read access on cadets"
  on public.cadets for select
  to anon, authenticated
  using (true);

-- Allow service role full access (for admin operations via backend)
create policy "service role full access on cadets"
  on public.cadets for all
  to service_role
  using (true) with check (true);

-- ──────────────────────────────────────────────
-- 2. notices table
-- ──────────────────────────────────────────────
create table if not exists public.notices (
  id         bigint generated always as identity primary key,
  title      text not null,
  content    text not null,
  type       text default 'info',
  image_url  text default '',
  created_at timestamptz default now()
);

alter table public.notices enable row level security;

-- Allow anonymous/authenticated users to read notices
create policy "allow read access on notices"
  on public.notices for select
  to anon, authenticated
  using (true);

-- Allow service role full access (for admin CRUD via backend)
create policy "service role full access on notices"
  on public.notices for all
  to service_role
  using (true) with check (true);

-- ──────────────────────────────────────────────
-- 3. flight_days table
-- ──────────────────────────────────────────────
create table if not exists public.flight_days (
  id         bigint generated always as identity primary key,
  date       date not null unique,
  created_at timestamptz default now()
);

alter table public.flight_days enable row level security;

-- Allow anonymous/authenticated users to read flight days
create policy "allow read access on flight_days"
  on public.flight_days for select
  to anon, authenticated
  using (true);

-- Allow service role full access (for admin CRUD via backend)
create policy "service role full access on flight_days"
  on public.flight_days for all
  to service_role
  using (true) with check (true);

-- ──────────────────────────────────────────────
-- 4. attendance table
-- ──────────────────────────────────────────────
create table if not exists public.attendance (
  id            bigint generated always as identity primary key,
  cadet_id      bigint not null references public.cadets(id) on delete cascade,
  flight_day_id bigint not null references public.flight_days(id) on delete cascade,
  status        text not null check (status in ('Present', 'Absent', 'Suspended')),
  created_at    timestamptz default now(),
  unique (cadet_id, flight_day_id)
);

alter table public.attendance enable row level security;

-- Allow anonymous/authenticated users to read attendance
create policy "allow read access on attendance"
  on public.attendance for select
  to anon, authenticated
  using (true);

-- Allow service role full access (for admin CRUD via backend)
create policy "service role full access on attendance"
  on public.attendance for all
  to service_role
  using (true) with check (true);

-- ──────────────────────────────────────────────
-- 5. Indexes for performance
-- ──────────────────────────────────────────────
create index if not exists idx_cadets_cadet_no on public.cadets(cadet_no);
create index if not exists idx_cadets_is_admin on public.cadets(is_admin);
create index if not exists idx_notices_created_at on public.notices(created_at desc);
create index if not exists idx_flight_days_date on public.flight_days(date desc);
create index if not exists idx_attendance_cadet_id on public.attendance(cadet_id);
create index if not exists idx_attendance_flight_day_id on public.attendance(flight_day_id);
create index if not exists idx_attendance_cadet_flight_day on public.attendance(cadet_id, flight_day_id);

-- ──────────────────────────────────────────────
-- 6. Seed default users (run once after table creation)
-- ──────────────────────────────────────────────
-- Default password for all seed users is 'password'
-- The backend will hash this on first deploy via seedDefaultUsers()
-- If running manually, use:
-- INSERT INTO public.cadets (name, cadet_no, password_hash, roll_sec, batch, rank, shift, nationality, sex, is_admin)
-- VALUES
--   ('John Doe', '001', '$2b$10$...', '12A', '02', 'CUO', 'EV', 'Bangladeshi', 'Male', false),
--   ('Jane Smith', '002', '$2b$10$...', '11B', '01', 'SGT', 'BV', 'Bangladeshi', 'Female', false),
--   ('Amor Ibne Hossain', '25561220', '$2b$10$...', '3279 H', '2027', 'Cadet Lance Corporal', 'BV', 'Bangladeshi', 'Male', true)
-- ON CONFLICT (cadet_no) DO NOTHING;