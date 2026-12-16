-- password_reset_otps table DDL
-- Used by the automated Email-OTP password reset flow (GAS relay)
-- Created: 2026-12-16

CREATE TABLE password_reset_otps (
  id BIGSERIAL PRIMARY KEY,
  cadet_no TEXT NOT NULL,
  personal_email TEXT NOT NULL,
  otp_hash TEXT NOT NULL,                    -- SHA-256 hash of the 6-digit OTP (never store plaintext)
  expires_at TIMESTAMPTZ NOT NULL,           -- OTP expiry: 10 minutes from creation
  attempts INTEGER NOT NULL DEFAULT 0,       -- Max 5 verification attempts before rate limit
  verified BOOLEAN NOT NULL DEFAULT false,   -- Set true after successful OTP match
  reset_token TEXT,                          -- 32-byte hex token issued on successful verify (15 min validity)
  reset_token_expires_at TIMESTAMPTZ,        -- Expiry for reset_token
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for common query patterns
CREATE INDEX idx_password_reset_otps_cadet_no_created_at ON password_reset_otps(cadet_no, created_at DESC);
CREATE INDEX idx_password_reset_otps_reset_token ON password_reset_otps(reset_token) WHERE reset_token IS NOT NULL;

-- RLS policies (recommended)
-- Enable RLS if not already enabled at project level
-- ALTER TABLE password_reset_otps ENABLE ROW LEVEL SECURITY;

-- Service role (backend) has full access via SUPABASE_SECRET_KEY
-- No public/anon access — all operations go through server.js endpoints
