CREATE TABLE odonto.domain_quotes (
    id uuid PRIMARY KEY,
    clinic_id uuid NOT NULL REFERENCES odonto.clinics(id),
    version integer NOT NULL CHECK (version > 0),
    hostname text NOT NULL,
    operation text NOT NULL CHECK (operation IN ('registration', 'renewal')),
    registrar text NOT NULL,
    period_months integer NOT NULL CHECK (period_months BETWEEN 1 AND 120),
    amount_cents integer NOT NULL CHECK (amount_cents > 0),
    state text NOT NULL CHECK (state IN ('offered', 'superseded', 'accepted', 'settled', 'withdrawn')),
    offered_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL CHECK (expires_at > offered_at),
    offered_by uuid NOT NULL REFERENCES odonto.users(id),
    accepted_at timestamptz,
    accepted_by uuid REFERENCES odonto.users(id),
    settled_at timestamptz,
    settled_by uuid REFERENCES odonto.users(id),
    settlement_reference text UNIQUE,
    UNIQUE (clinic_id, version),
    CHECK ((accepted_at IS NULL) = (accepted_by IS NULL)),
    CHECK (state NOT IN ('accepted', 'settled') OR accepted_at IS NOT NULL),
    CHECK ((state = 'settled') = (settled_at IS NOT NULL AND settled_by IS NOT NULL AND settlement_reference IS NOT NULL))
);

CREATE UNIQUE INDEX ix_domain_quotes_pending
    ON odonto.domain_quotes (clinic_id)
    WHERE state IN ('offered', 'accepted');
