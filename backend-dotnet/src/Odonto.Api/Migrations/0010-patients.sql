CREATE TABLE odonto.patients (
    id uuid PRIMARY KEY, clinic_id uuid NOT NULL, dentist_id uuid NOT NULL,
    name text NOT NULL, age_group text NOT NULL CHECK (age_group IN ('adult','minor','unknown')),
    date_of_birth date, cpf text, phone text, email text, whatsapp boolean NOT NULL,
    plan_id uuid, protected_card text, state text NOT NULL CHECK (state IN ('draft','active','inactive')),
    UNIQUE (clinic_id, id), UNIQUE (clinic_id, dentist_id, id),
    FOREIGN KEY (clinic_id, dentist_id) REFERENCES odonto.dentists(clinic_id, id),
    FOREIGN KEY (clinic_id, plan_id) REFERENCES odonto.insurance_plans(clinic_id, id)
);
CREATE UNIQUE INDEX patients_cpf ON odonto.patients (clinic_id, dentist_id, cpf) WHERE cpf IS NOT NULL;
CREATE INDEX patients_list ON odonto.patients (clinic_id, dentist_id, name, id);
CREATE INDEX patients_phone ON odonto.patients (clinic_id, dentist_id, phone) WHERE phone IS NOT NULL;

CREATE TABLE odonto.responsibles (
    id uuid PRIMARY KEY, clinic_id uuid NOT NULL, patient_id uuid NOT NULL,
    name text NOT NULL, relation text NOT NULL, phone text, email text,
    legal boolean NOT NULL, primary_contact boolean NOT NULL, active boolean NOT NULL,
    FOREIGN KEY (clinic_id, patient_id) REFERENCES odonto.patients(clinic_id, id),
    CHECK (phone IS NOT NULL OR email IS NOT NULL)
);
CREATE UNIQUE INDEX responsible_primary
ON odonto.responsibles (clinic_id, patient_id) WHERE primary_contact AND active;

CREATE TABLE odonto.patient_notes (
    id uuid PRIMARY KEY, clinic_id uuid NOT NULL, patient_id uuid NOT NULL,
    author_id uuid REFERENCES odonto.users(id),
    body text NOT NULL, parent_id uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (clinic_id, patient_id, id),
    FOREIGN KEY (clinic_id, patient_id) REFERENCES odonto.patients(clinic_id, id),
    FOREIGN KEY (clinic_id, patient_id, parent_id) REFERENCES odonto.patient_notes(clinic_id, patient_id, id)
);
CREATE INDEX patient_notes_list ON odonto.patient_notes (clinic_id, patient_id, created_at DESC);
