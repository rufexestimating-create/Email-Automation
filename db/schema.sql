-- Power Automation database schema
-- Replaces data/config.json, email automation.csv, and in-memory run state.

CREATE TABLE IF NOT EXISTS campaigns (
    id SERIAL PRIMARY KEY,
    key TEXT UNIQUE NOT NULL,              -- e.g. 'archtri', 'cadtri'
    label TEXT NOT NULL,
    subtitle TEXT,
    signature_title TEXT,
    phone TEXT,
    schedule JSONB NOT NULL DEFAULT '[]',  -- e.g. ["17:30","19:00"]
    emails_per_account INTEGER NOT NULL DEFAULT 15,
    delay_seconds INTEGER NOT NULL DEFAULT 15,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS accounts (
    id SERIAL PRIMARY KEY,
    campaign_id INTEGER NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    app_password TEXT NOT NULL,
    active BOOLEAN NOT NULL DEFAULT true,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (campaign_id, email)
);

CREATE TABLE IF NOT EXISTS templates (
    id SERIAL PRIMARY KEY,
    campaign_id INTEGER NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS contacts (
    id SERIAL PRIMARY KEY,
    campaign_id INTEGER NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending', -- pending | sent | skipped | failed
    sort_order INTEGER NOT NULL DEFAULT 0,
    sent_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (campaign_id, email)
);
CREATE INDEX IF NOT EXISTS idx_contacts_campaign_status ON contacts (campaign_id, status, sort_order);

CREATE TABLE IF NOT EXISTS send_logs (
    id BIGSERIAL PRIMARY KEY,
    campaign_id INTEGER NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
    contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL,
    template_id INTEGER REFERENCES templates(id) ON DELETE SET NULL,
    status TEXT NOT NULL,   -- success | error | skipped
    message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_send_logs_campaign_created ON send_logs (campaign_id, created_at DESC);

CREATE TABLE IF NOT EXISTS runs (
    id SERIAL PRIMARY KEY,
    campaign_id INTEGER NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    ended_at TIMESTAMPTZ,
    status TEXT NOT NULL DEFAULT 'running' -- running | finished | stopped
);

CREATE TABLE IF NOT EXISTS replies (
    id SERIAL PRIMARY KEY,
    campaign_id INTEGER REFERENCES campaigns(id) ON DELETE CASCADE,
    account_email TEXT NOT NULL,
    from_email TEXT NOT NULL,
    from_name TEXT,
    subject TEXT,
    body_text TEXT,
    message_uid INTEGER NOT NULL,
    received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    is_read BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (account_email, message_uid)
);
CREATE INDEX IF NOT EXISTS idx_replies_account_received ON replies (account_email, received_at DESC);

CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_login_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users (lower(email));

-- Each user owns exactly one campaign (their accounts, templates, contacts, schedule).
-- Campaigns with user_id NULL (old test data) are not visible to anyone.
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id) ON DELETE CASCADE;
CREATE UNIQUE INDEX IF NOT EXISTS idx_campaigns_user ON campaigns (user_id) WHERE user_id IS NOT NULL;

-- ───────────── Email tracking (opens / clicks) ─────────────
-- Per-user switches. Tracking also needs TRACKING_BASE_URL (a public address) to be set.
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS track_opens  BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS track_clicks BOOLEAN NOT NULL DEFAULT true;

-- Each sent email keeps its own history, so it survives deleting contacts or editing templates.
ALTER TABLE send_logs ADD COLUMN IF NOT EXISTS token     TEXT;                      -- random id used in the pixel / link URLs
ALTER TABLE send_logs ADD COLUMN IF NOT EXISTS recipient TEXT;
ALTER TABLE send_logs ADD COLUMN IF NOT EXISTS sender    TEXT;
ALTER TABLE send_logs ADD COLUMN IF NOT EXISTS subject   TEXT;
ALTER TABLE send_logs ADD COLUMN IF NOT EXISTS links     JSONB NOT NULL DEFAULT '[]'; -- URLs that were wrapped for click tracking
CREATE UNIQUE INDEX IF NOT EXISTS idx_send_logs_token ON send_logs (token) WHERE token IS NOT NULL;

CREATE TABLE IF NOT EXISTS email_events (
    id BIGSERIAL PRIMARY KEY,
    send_log_id BIGINT NOT NULL REFERENCES send_logs(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,                      -- open | click
    link_index INTEGER,
    user_agent TEXT,
    automated BOOLEAN NOT NULL DEFAULT false, -- security scanner / instant prefetch, not a real person
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_email_events_log ON email_events (send_log_id, kind);

-- ───────────── Contact batches (one per import, so you can tell which list arrived when) ─────────────
CREATE TABLE IF NOT EXISTS contact_batches (
    id SERIAL PRIMARY KEY,
    campaign_id INTEGER NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'paste',   -- paste | csv | earlier
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_contact_batches_campaign ON contact_batches (campaign_id, created_at DESC);
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS batch_id INTEGER REFERENCES contact_batches(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_contacts_batch ON contacts (batch_id);

-- Contacts that existed before batches: group them by the day they were added.
WITH days AS (
    SELECT campaign_id, date_trunc('day', created_at) AS day, min(created_at) AS first_at
    FROM contacts WHERE batch_id IS NULL GROUP BY 1, 2
), made AS (
    INSERT INTO contact_batches (campaign_id, name, source, created_at)
    SELECT campaign_id, 'Imported ' || to_char(day, 'DD Mon YYYY'), 'earlier', first_at FROM days
    RETURNING id, campaign_id, created_at
)
UPDATE contacts c SET batch_id = m.id
FROM made m JOIN days d ON d.campaign_id = m.campaign_id AND d.first_at = m.created_at
WHERE c.batch_id IS NULL AND c.campaign_id = m.campaign_id AND date_trunc('day', c.created_at) = d.day;

-- Timezone the schedule times are written in (IANA name such as Asia/Karachi). NULL = not set yet (treated as UTC).
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS timezone TEXT;

-- Password reset tokens (one-time use, 1 hour expiry)
CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token TEXT NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_prt_token ON password_reset_tokens (token) WHERE used_at IS NULL;

-- ───────────── Email verification ─────────────
-- NULL = not verified yet. Accounts that existed before this column are treated as verified,
-- so adding verification does not lock anyone out.
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ;
UPDATE users SET email_verified_at = created_at WHERE email_verified_at IS NULL;

CREATE TABLE IF NOT EXISTS email_verification_tokens (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token TEXT NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_evt_token ON email_verification_tokens (token) WHERE used_at IS NULL;
