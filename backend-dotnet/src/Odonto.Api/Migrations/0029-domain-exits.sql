ALTER TABLE odonto.clinic_sites ALTER COLUMN hostname DROP NOT NULL;

ALTER TABLE odonto.clinic_sites ADD CONSTRAINT clinic_sites_detached_unpublished
    CHECK (hostname IS NOT NULL OR (verified_at IS NULL AND published IS NULL AND previous_publication IS NULL AND published_at IS NULL));

CREATE TABLE odonto.domain_exits (
    id uuid PRIMARY KEY,
    clinic_id uuid NOT NULL REFERENCES odonto.clinics(id),
    hostname text NOT NULL,
    kind text NOT NULL CHECK (kind IN ('transfer', 'closure')),
    requested_at timestamptz NOT NULL,
    requested_by uuid NOT NULL REFERENCES odonto.users(id),
    published jsonb,
    previous_publication jsonb,
    published_at timestamptz,
    completed_at timestamptz,
    completed_by uuid REFERENCES odonto.users(id),
    registrar_reference text,
    CHECK (completed_at IS NULL OR completed_at >= requested_at),
    CHECK ((completed_at IS NULL AND completed_by IS NULL AND registrar_reference IS NULL)
        OR (completed_at IS NOT NULL AND completed_by IS NOT NULL AND registrar_reference IS NOT NULL))
);

CREATE UNIQUE INDEX ix_domain_exits_pending ON odonto.domain_exits (clinic_id) WHERE completed_at IS NULL;
CREATE INDEX ix_domain_exits_history ON odonto.domain_exits (clinic_id, requested_at DESC, id);
CREATE INDEX ix_domain_exits_last_release ON odonto.domain_exits (hostname, completed_at DESC) WHERE completed_at IS NOT NULL;
