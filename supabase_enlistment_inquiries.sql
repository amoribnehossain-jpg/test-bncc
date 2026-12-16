-- Supabase table for Cadet Enlistment Inquiries
-- Run this in your Supabase SQL Editor

CREATE TABLE IF NOT EXISTS enlistment_inquiries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name TEXT NOT NULL,
    class_section TEXT NOT NULL,
    email TEXT NOT NULL,
    whatsapp TEXT NOT NULL,
    motivation TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'selected', 'rejected')),
    emailed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable Row Level Security
ALTER TABLE enlistment_inquiries ENABLE ROW LEVEL SECURITY;

-- Policy: Allow public insert (for frontend form submissions)
CREATE POLICY "Allow public insert" ON enlistment_inquiries
    FOR INSERT TO anon
    WITH CHECK (true);

-- Policy: Allow authenticated admin users to read all
CREATE POLICY "Allow admin read" ON enlistment_inquiries
    FOR SELECT TO authenticated
    USING (true);

-- Policy: Allow authenticated admin users to update
CREATE POLICY "Allow admin update" ON enlistment_inquiries
    FOR UPDATE TO authenticated
    USING (true);

-- Policy: Allow authenticated admin users to delete
CREATE POLICY "Allow admin delete" ON enlistment_inquiries
    FOR DELETE TO authenticated
    USING (true);

-- Index for faster status filtering and sorting
CREATE INDEX IF NOT EXISTS idx_enlistment_inquiries_status ON enlistment_inquiries(status);
CREATE INDEX IF NOT EXISTS idx_enlistment_inquiries_created_at ON enlistment_inquiries(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_enlistment_inquiries_email ON enlistment_inquiries(email);