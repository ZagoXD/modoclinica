CREATE TABLE odonto.account_links (
    token_hash text PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES odonto.users(id),
    purpose text NOT NULL CHECK (purpose IN ('reset', 'invite')),
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL,
    UNIQUE (user_id, purpose)
);

CREATE TABLE odonto.mail_outbox (
    id uuid PRIMARY KEY,
    recipient text NOT NULL,
    subject text NOT NULL,
    protected_body text NOT NULL,
    attempts int NOT NULL DEFAULT 0,
    next_attempt_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL
);
CREATE INDEX mail_outbox_ready ON odonto.mail_outbox(next_attempt_at, expires_at);

CREATE TABLE odonto.recovery_requests (
    id uuid PRIMARY KEY,
    email text NOT NULL UNIQUE,
    requested_at timestamptz NOT NULL
);
