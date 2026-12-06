CREATE TABLE odonto.phone_line_orders (
    id uuid PRIMARY KEY,
    clinic_id uuid NOT NULL REFERENCES odonto.clinics(id),
    area_code text NOT NULL CHECK (area_code ~ '^[1-9][0-9]$'),
    state text NOT NULL CHECK (state IN ('requested','offered','accepted','simulated','released')),
    offer_version integer NOT NULL DEFAULT 0 CHECK (offer_version >= 0),
    monthly_cents integer CHECK (monthly_cents > 0),
    setup_cents integer CHECK (setup_cents >= 0),
    expires_at timestamptz,
    provider_reference text UNIQUE,
    created_at timestamptz NOT NULL,
    changed_at timestamptz NOT NULL,
    CHECK (state NOT IN ('offered','accepted','simulated') OR
        (monthly_cents IS NOT NULL AND setup_cents IS NOT NULL AND expires_at IS NOT NULL))
);
CREATE UNIQUE INDEX phone_line_orders_open ON odonto.phone_line_orders(clinic_id) WHERE state <> 'released';
