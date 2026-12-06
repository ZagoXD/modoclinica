CREATE TABLE odonto.whatsapp_channels (
    clinic_id uuid PRIMARY KEY REFERENCES odonto.clinics(id),
    sender text NOT NULL UNIQUE,
    mode text NOT NULL CHECK (mode IN ('simulator','production_demo')),
    enabled boolean NOT NULL,
    changed_at timestamptz NOT NULL
);

CREATE TABLE odonto.whatsapp_jobs (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    clinic_id uuid NOT NULL REFERENCES odonto.clinics(id),
    appointment_id uuid NOT NULL REFERENCES odonto.appointments(id),
    kind text NOT NULL CHECK (kind IN ('receipt','reminder','reschedule','cancellation')),
    starts_at timestamptz NOT NULL,
    run_at timestamptz NOT NULL,
    state text NOT NULL DEFAULT 'pending' CHECK (state IN
        ('pending','superseded','sending','simulated','accepted','delivered','failed','review')),
    provider_sid text UNIQUE,
    reserved_at timestamptz,
    last_status_at timestamptz
);

CREATE INDEX whatsapp_jobs_due ON odonto.whatsapp_jobs (run_at,id) WHERE state='pending';

CREATE TABLE odonto.whatsapp_callbacks (
    sender text NOT NULL,
    message_sid text NOT NULL,
    kind text NOT NULL,
    status text NOT NULL,
    received_at timestamptz NOT NULL,
    PRIMARY KEY (sender,message_sid,kind,status)
);

CREATE TABLE odonto.whatsapp_opt_out (
    clinic_id uuid NOT NULL REFERENCES odonto.clinics(id),
    phone text NOT NULL,
    created_at timestamptz NOT NULL,
    PRIMARY KEY (clinic_id,phone)
);
