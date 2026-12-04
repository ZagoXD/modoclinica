CREATE TABLE odonto.privacy_requests (
    id uuid PRIMARY KEY, clinic_id uuid NOT NULL REFERENCES odonto.clinics(id),
    patient_ids uuid[] NOT NULL CHECK (cardinality(patient_ids) BETWEEN 1 AND 30),
    kind text NOT NULL CHECK (kind IN ('access','correction','retention')),
    status text NOT NULL CHECK (status IN ('open','verified','resolved')),
    resolution text,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (clinic_id,id)
);
CREATE INDEX privacy_requests_clinic ON odonto.privacy_requests(clinic_id,created_at DESC,id);

CREATE TABLE odonto.privacy_exports (
    request_id uuid PRIMARY KEY, clinic_id uuid NOT NULL, protected_payload text NOT NULL,
    expires_at timestamptz NOT NULL,
    FOREIGN KEY (clinic_id,request_id) REFERENCES odonto.privacy_requests(clinic_id,id)
);

CREATE TABLE odonto.support_grants (
    id uuid PRIMARY KEY, clinic_id uuid NOT NULL REFERENCES odonto.clinics(id),
    operator_id uuid NOT NULL REFERENCES odonto.users(id), ticket text NOT NULL,
    purpose text NOT NULL, expires_at timestamptz NOT NULL, revoked_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX support_active ON odonto.support_grants(operator_id,clinic_id,expires_at);
