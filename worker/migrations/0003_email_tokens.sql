-- Atlas 1.13.0 — Email verification and password reset tokens
-- Only the SHA-256 of each token is stored, so the table is useless to anyone who reads it.
-- One live token per user per kind: asking for a new link retires the previous one.

CREATE TABLE IF NOT EXISTS email_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_email_tokens_user_kind
  ON email_tokens (user_id, kind);

CREATE INDEX IF NOT EXISTS idx_email_tokens_hash
  ON email_tokens (token_hash);
