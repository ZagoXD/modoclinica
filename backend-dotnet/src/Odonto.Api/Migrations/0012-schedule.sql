CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE odonto.schedule_blocks (
    id uuid PRIMARY KEY, clinic_id uuid NOT NULL, dentist_id uuid NOT NULL, unit_id uuid,
    starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL, reason text NOT NULL,
    FOREIGN KEY (clinic_id,dentist_id) REFERENCES odonto.dentists(clinic_id,id),
    FOREIGN KEY (clinic_id,dentist_id,unit_id) REFERENCES odonto.dentist_units(clinic_id,dentist_id,unit_id),
    CHECK (ends_at > starts_at)
);
CREATE INDEX schedule_blocks_calendar ON odonto.schedule_blocks(clinic_id,dentist_id,starts_at,ends_at);

CREATE TABLE odonto.appointments (
    id uuid PRIMARY KEY, clinic_id uuid NOT NULL, dentist_id uuid NOT NULL, unit_id uuid NOT NULL,
    patient_id uuid NOT NULL, procedure_id uuid NOT NULL, plan_id uuid, plan_name text,
    mode text NOT NULL CHECK (mode IN ('private','insurance')),
    starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL,
    busy_start timestamptz NOT NULL, busy_end timestamptz NOT NULL,
    duration int NOT NULL CHECK (duration BETWEEN 1 AND 1440),
    amount numeric(12,2) NOT NULL CHECK (amount >= 0), currency text NOT NULL CHECK(currency='BRL'),
    price_source text NOT NULL, price_table_id uuid, price_table_name text,
    status text NOT NULL CHECK (status IN ('scheduled','confirmed','cancelled','completed','absent')),
    source text NOT NULL CHECK(source IN ('manual','phone','in_person','whatsapp')),
    notes text, created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (clinic_id,id),
    FOREIGN KEY (clinic_id,dentist_id,patient_id) REFERENCES odonto.patients(clinic_id,dentist_id,id),
    FOREIGN KEY (clinic_id,dentist_id,unit_id) REFERENCES odonto.dentist_units(clinic_id,dentist_id,unit_id),
    FOREIGN KEY (clinic_id,procedure_id) REFERENCES odonto.procedures(clinic_id,id),
    FOREIGN KEY (clinic_id,plan_id) REFERENCES odonto.insurance_plans(clinic_id,id),
    FOREIGN KEY (clinic_id,price_table_id) REFERENCES odonto.price_tables(clinic_id,id),
    CHECK ((mode='insurance') = (plan_id IS NOT NULL)),
    CHECK (busy_start <= starts_at AND starts_at < ends_at AND ends_at <= busy_end),
    EXCLUDE USING gist (
        clinic_id WITH =, dentist_id WITH =, tstzrange(busy_start,busy_end,'[)') WITH &&
    ) WHERE (status IN ('scheduled','confirmed'))
);
CREATE INDEX appointments_clinic_start ON odonto.appointments (clinic_id,starts_at,id);
CREATE INDEX appointments_patient_start ON odonto.appointments (clinic_id,patient_id,starts_at DESC);

CREATE TABLE odonto.appointment_events (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, clinic_id uuid NOT NULL, appointment_id uuid NOT NULL,
    actor_id uuid REFERENCES odonto.users(id), action text NOT NULL, previous_status text,
    status text NOT NULL, reason text, prior jsonb, updated jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (clinic_id,appointment_id) REFERENCES odonto.appointments(clinic_id,id)
);
CREATE INDEX appointment_events_by_id ON odonto.appointment_events (clinic_id,appointment_id,id);
