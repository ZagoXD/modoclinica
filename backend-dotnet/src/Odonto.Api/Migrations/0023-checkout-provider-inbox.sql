CREATE TABLE odonto.checkout_provider_inbox (
    resource_id text PRIMARY KEY,
    state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','applied','review')),
    attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    received_at timestamptz NOT NULL,
    next_attempt_at timestamptz NOT NULL,
    reviewed_at timestamptz,
    result text,
    CHECK (resource_id ~ '^[A-Za-z0-9]{1,80}$')
);

CREATE INDEX checkout_provider_due ON odonto.checkout_provider_inbox (next_attempt_at, resource_id)
    WHERE state = 'pending';
