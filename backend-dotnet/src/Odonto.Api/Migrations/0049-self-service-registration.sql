ALTER TABLE odonto.phone_line_orders ADD COLUMN provider_monthly_usd numeric(10,2)
    CHECK (provider_monthly_usd > 0);

CREATE TABLE odonto.registrar_orders (
    clinic_id uuid PRIMARY KEY REFERENCES odonto.clinics(id),
    hostname text NOT NULL UNIQUE,
    registration_usd numeric(10,2) NOT NULL CHECK (registration_usd > 0),
    renewal_usd numeric(10,2) NOT NULL CHECK (renewal_usd > 0),
    state text NOT NULL CHECK (state IN ('pending','action_required','registered','linked','failed')),
    created_at timestamptz NOT NULL
);
