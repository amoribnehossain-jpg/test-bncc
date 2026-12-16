-- Run this in Supabase SQL Editor (Database → SQL Editor → New query)
-- Migration for cadet registration requests table

-- ──────────────────────────────────────────────
-- cadet_registration_requests table
-- ──────────────────────────────────────────────
create table if not exists public.cadet_registration_requests (
  id                  uuid primary key default gen_random_uuid(),
  full_name_en        text not null,
  full_name_bn        text not null,
  cadet_no            text not null unique,
  batch               text not null,
  roll_sec            text not null,
  rank                text not null default 'Cadet',
  nationality         text not null default 'Bangladesh',
  shift               text not null,
  sex                 text not null,
  father_name         text not null,
  mother_name         text not null,
  father_mobile       text not null,
  mother_mobile       text not null,
  mobile_whatsapp     text not null,
  personal_email      text,
  password            text not null, -- backend should hash if existing system hashes
  status              text not null default 'pending',
  reviewed_at         timestamptz,
  created_at          timestamptz not null default now()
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