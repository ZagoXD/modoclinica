CREATE TABLE odonto.domain_onboarding (
    clinic_id uuid PRIMARY KEY REFERENCES odonto.clinics(id),
    hostname text NOT NULL,
    mode text NOT NULL CHECK (mode IN ('connect','migrate','register')),
    zone text,
    token text NOT NULL,
    nameservers text[],
    expires_at timestamptz NOT NULL,
    ownership_at timestamptz,
    delegated_at timestamptz
);
