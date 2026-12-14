-- Add pdf_url to the notices table
-- Run this in Supabase SQL Editor before deploying the new server code
alter table public.notices add column if not exists pdf_url text default '';
