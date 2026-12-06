CREATE TABLE odonto.checkout_attempts (
    id uuid PRIMARY KEY,
    clinic_id uuid NOT NULL REFERENCES odonto.subscriptions(clinic_id),
    offer_version integer NOT NULL CHECK (offer_version > 0),
    plan text NOT NULL CHECK (plan IN ('solo','clinic')),
    amount_cents integer NOT NULL CHECK (amount_cents > 0),
    payer_email text NOT NULL,
    state text NOT NULL CHECK (state IN ('creating','pending','review','approved','rejected')),
    provider_id text UNIQUE,
    checkout_url text,
    created_at timestamptz NOT NULL
);

CREATE UNIQUE INDEX checkout_attempts_open
    ON odonto.checkout_attempts(clinic_id) WHERE state IN ('creating','pending','review');

CREATE TABLE odonto.checkout_test_payments (
    reference text PRIMARY KEY,
    checkout_id uuid NOT NULL REFERENCES odonto.checkout_attempts(id),
    competence date NOT NULL CHECK (extract(day FROM competence) = 1),
    approved_at timestamptz NOT NULL,
    UNIQUE (checkout_id, competence)
);
