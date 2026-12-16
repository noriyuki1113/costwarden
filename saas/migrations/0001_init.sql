-- CostWarden initial schema (Cloudflare D1 / SQLite)
-- Timestamps are ISO-8601 UTC strings; calendar dates are YYYY-MM-DD.
PRAGMA foreign_keys = ON;

CREATE TABLE users (
  id                  TEXT PRIMARY KEY,
  email               TEXT NOT NULL UNIQUE,
  -- 8-char lowercase alphanumeric: {forwarding_token}@bills.costwarden.com
  forwarding_token    TEXT NOT NULL UNIQUE,
  slack_webhook_url   TEXT,
  stripe_customer_id  TEXT UNIQUE,
  subscription_status TEXT NOT NULL DEFAULT 'trialing'
                      CHECK (subscription_status IN ('trialing', 'active', 'canceled', 'past_due')),
  trial_ends_at       TEXT,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE sessions (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL UNIQUE,  -- SHA-256 of the session secret; the secret itself is never stored
  expires_at  TEXT NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

-- One-time magic-link tokens (hash only). Needed for single-use, expiring sign-in links.
CREATE TABLE magic_links (
  token_hash  TEXT PRIMARY KEY,
  email       TEXT NOT NULL,
  expires_at  TEXT NOT NULL,
  used_at     TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_magic_links_email ON magic_links(email, created_at);

CREATE TABLE subscriptions (
  id                 TEXT PRIMARY KEY,
  user_id            TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vendor_name        TEXT NOT NULL,
  -- Normalized vendor name used to match invoices from the same vendor.
  vendor_key         TEXT NOT NULL,
  category           TEXT,
  billing_cycle      TEXT NOT NULL CHECK (billing_cycle IN ('monthly', 'yearly', 'one_time', 'trial')),
  last_amount_cents  INTEGER NOT NULL,
  currency           TEXT NOT NULL,
  next_renewal_date  TEXT,
  cancel_url         TEXT,
  status             TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  updated_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (user_id, vendor_key)
);
CREATE INDEX idx_subscriptions_renewal ON subscriptions(status, next_renewal_date);

CREATE TABLE invoice_logs (
  id               TEXT PRIMARY KEY,
  subscription_id  TEXT NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
  user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  billed_at        TEXT NOT NULL,
  amount_cents     INTEGER NOT NULL,
  currency         TEXT NOT NULL,
  diff_percent     REAL,
  alert_sent       INTEGER NOT NULL DEFAULT 0 CHECK (alert_sent IN (0, 1)),
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_invoice_logs_sub ON invoice_logs(subscription_id, billed_at);
CREATE INDEX idx_invoice_logs_user ON invoice_logs(user_id, created_at);
