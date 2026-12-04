CREATE TABLE odonto.clinics (
    id uuid PRIMARY KEY,
    slug text NOT NULL UNIQUE,
    name text NOT NULL,
    time_zone text NOT NULL DEFAULT 'America/Sao_Paulo',
    state text NOT NULL DEFAULT 'active' CHECK (state IN ('active', 'inactive')),
    created_at timestamptz NOT NULL DEFAULT now()
);
