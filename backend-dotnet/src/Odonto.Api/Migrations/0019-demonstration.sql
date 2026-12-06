ALTER TABLE odonto.subscriptions ADD COLUMN is_demonstration boolean NOT NULL DEFAULT false;

CREATE TABLE odonto.demonstration_grants (
    clinic_id uuid PRIMARY KEY REFERENCES odonto.subscriptions(clinic_id),
    plan text NOT NULL CHECK (plan IN ('solo','clinic')),
    starts_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL CHECK (expires_at > starts_at),
    reason text NOT NULL CHECK (length(reason) BETWEEN 1 AND 300),
    changed_by uuid NOT NULL REFERENCES odonto.users(id),
    revoked_at timestamptz
);
