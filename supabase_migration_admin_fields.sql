-- Run this in Supabase SQL Editor (Database → SQL Editor → New query)
-- Adds admin-only contact & family fields to the cadets table
-- Safe to re-run (uses IF NOT EXISTS)

ALTER TABLE public.cadets
  ADD COLUMN IF NOT EXISTS present_address   text default '',
  ADD COLUMN IF NOT EXISTS permanent_address text default '',
  ADD COLUMN IF NOT EXISTS fathers_name      text default '',
  ADD COLUMN IF NOT EXISTS mothers_name      text default '',
  ADD COLUMN IF NOT EXISTS mobile_whatsapp   text default '';

CREATE INDEX IF NOT EXISTS idx_cadets_mobile_whatsapp ON public.cadets(mobile_whatsapp);
