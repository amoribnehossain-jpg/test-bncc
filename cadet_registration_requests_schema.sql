-- Run this in Supabase SQL Editor (Database → SQL Editor → New query)
-- Migration for cadet registration requests table

-- ──────────────────────────────────────────────
-- cadet_registration_requests table
-- ──────────────────────────────────────────────
create table if not exists public.cadet_registration_requests (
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
  present_address  text default '',
  permanent_address text default '',
  fathers_name     text default '',
  mothers_name     text default '',
  mobile_whatsapp  text default '',
  status         text not null check (status in ('pending', 'approved', 'rejected')) default 'pending',
  created_at     timestamptz default now(),
  reviewed_at    timestamptz,
  reviewed_by    bigint references public.cadets(id) on delete set null,
  rejection_reason text
);

alter table public.cadet_registration_requests enable row level security;

-- Allow anonymous users to submit registration requests (public endpoint)
create policy "allow insert for anon on cadet_registration_requests"
  on public.cadet_registration_requests for insert
  to anon
  with check (true);

-- Allow service role full access (for admin operations via backend)
create policy "service role full access on cadet_registration_requests"
  on public.cadet_registration_requests for all
  to service_role
  using (true) with check (true);

-- Allow authenticated users to read their own requests (optional, for status checking)
create policy "allow read access on cadet_registration_requests"
  on public.cadet_registration_requests for select
  to anon, authenticated
  using (true);

-- ──────────────────────────────────────────────
-- Indexes for performance
-- ──────────────────────────────────────────────
create index if not exists idx_cadet_registration_requests_cadet_no on public.cadet_registration_requests(cadet_no);
create index if not exists idx_cadet_registration_requests_status on public.cadet_registration_requests(status);
create index if not exists idx_cadet_registration_requests_created_at on public.cadet_registration_requests(created_at desc);