CREATE TABLE odonto.users (
    id uuid PRIMARY KEY,
    clinic_id uuid REFERENCES odonto.clinics(id),
    dentist_id uuid,
    email text NOT NULL UNIQUE CHECK (email = lower(email)),
    display_name text NOT NULL,
    role text NOT NULL CHECK (role IN ('operator','admin','reception','dentist')),
    password_hash text,
    active boolean NOT NULL DEFAULT true,
    notes_access boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (clinic_id, id),
    UNIQUE (clinic_id, dentist_id),
    CHECK ((role = 'operator') = (clinic_id IS NULL)),
    CHECK ((role = 'dentist') = (dentist_id IS NOT NULL))
);

CREATE TABLE odonto.sessions (
    token_hash text PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES odonto.users(id),
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_user ON odonto.sessions(user_id);

CREATE TABLE odonto.audit (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    clinic_id uuid REFERENCES odonto.clinics(id),
    actor_id uuid REFERENCES odonto.users(id),
    action text NOT NULL,
    object_id uuid,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_clinic_time ON odonto.audit(clinic_id, created_at DESC);
