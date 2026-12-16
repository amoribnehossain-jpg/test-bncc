-- Migration: add ONLY the missing columns to the existing public.cadets table.
-- Does NOT rename or alter any existing columns. Safe to run more than once
-- (add column if not exists = no-op if the column already exists).
--
-- Run in Supabase SQL Editor, then restart the Render backend so the
-- Supabase client reloads its schema cache.

alter table public.cadets add column if not exists father_mobile  text;
alter table public.cadets add column if not exists mother_mobile  text;
alter table public.cadets add column if not exists personal_email text;
