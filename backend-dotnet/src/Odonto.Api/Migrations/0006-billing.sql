CREATE TABLE odonto.subscriptions (
    clinic_id uuid PRIMARY KEY REFERENCES odonto.clinics(id),
    plan text NOT NULL CHECK (plan IN ('solo','clinic')),
    overdue_since date,
    last_sequence bigint NOT NULL DEFAULT 0 CHECK (last_sequence >= 0)
);

CREATE TABLE odonto.billing_events (
    clinic_id uuid NOT NULL REFERENCES odonto.clinics(id),
    event_id uuid NOT NULL,
    sequence bigint NOT NULL CHECK (sequence > 0),
    plan text NOT NULL CHECK (plan IN ('solo','clinic')),
    overdue_since date,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (clinic_id, event_id),
    UNIQUE (clinic_id, sequence)
);

INSERT INTO odonto.subscriptions (clinic_id, plan)
SELECT id, CASE WHEN slug = 'consultorio-demo' THEN 'solo' ELSE 'clinic' END FROM odonto.clinics;
