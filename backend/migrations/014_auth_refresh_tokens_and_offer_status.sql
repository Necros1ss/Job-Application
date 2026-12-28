-- 014_auth_refresh_tokens_and_offer_status.sql
-- Adds 'offer' and 'declined' to application_status enum and creates refresh_tokens table for rotation/revocation.

ALTER TYPE application_status ADD VALUE IF NOT EXISTS 'offer';
ALTER TYPE application_status ADD VALUE IF NOT EXISTS 'declined';

CREATE TABLE IF NOT EXISTS refresh_tokens (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(64) UNIQUE NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_id ON refresh_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_expires_at ON refresh_tokens(expires_at);
