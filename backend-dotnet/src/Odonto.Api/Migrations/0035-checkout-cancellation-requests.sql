CREATE TABLE odonto.checkout_cancellation_requests (
    checkout_id uuid PRIMARY KEY REFERENCES odonto.checkout_attempts(id) ON DELETE CASCADE,
    state text NOT NULL CHECK (state IN ('pending', 'cancelled', 'review')),
    attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    next_attempt_at timestamptz NOT NULL
);

CREATE INDEX checkout_cancellation_requests_due ON odonto.checkout_cancellation_requests (next_attempt_at, checkout_id)
    WHERE state='pending';
