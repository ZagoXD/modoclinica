CREATE TABLE odonto.clinic_sites (
    clinic_id uuid PRIMARY KEY REFERENCES odonto.clinics(id),
    hostname text NOT NULL UNIQUE,
    verified_at timestamptz,
    draft jsonb,
    published jsonb,
    published_at timestamptz,
    previous_publication jsonb
);
