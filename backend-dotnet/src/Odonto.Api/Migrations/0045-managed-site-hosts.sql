CREATE TABLE odonto.managed_site_hosts (
    hostname text PRIMARY KEY,
    clinic_id uuid NOT NULL REFERENCES odonto.clinics(id),
    edge_id text UNIQUE,
    verified_at timestamptz
);
