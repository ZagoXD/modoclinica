CREATE TABLE odonto.insurers (
    id uuid PRIMARY KEY, clinic_id uuid NOT NULL REFERENCES odonto.clinics(id),
    name text NOT NULL, code text, active boolean NOT NULL,
    UNIQUE (clinic_id, id)
);
CREATE UNIQUE INDEX insurers_name ON odonto.insurers (clinic_id, lower(name));

CREATE TABLE odonto.insurance_plans (
    id uuid PRIMARY KEY, clinic_id uuid NOT NULL, insurer_id uuid NOT NULL,
    name text NOT NULL, code text, active boolean NOT NULL,
    UNIQUE (clinic_id, id),
    FOREIGN KEY (clinic_id, insurer_id) REFERENCES odonto.insurers(clinic_id, id)
);
CREATE UNIQUE INDEX insurance_plan_name ON odonto.insurance_plans (clinic_id, insurer_id, lower(name));

CREATE TABLE odonto.procedures (
    id uuid PRIMARY KEY, clinic_id uuid NOT NULL REFERENCES odonto.clinics(id),
    code text NOT NULL, name text NOT NULL, specialty_id uuid,
    duration int NOT NULL CHECK (duration > 0 AND duration <= 1440),
    base_price numeric(12,2) NOT NULL CHECK (base_price >= 0),
    buffer_before int NOT NULL CHECK (buffer_before BETWEEN 0 AND 240),
    buffer_after int NOT NULL CHECK (buffer_after BETWEEN 0 AND 240),
    instructions text, active boolean NOT NULL,
    UNIQUE (clinic_id, id), UNIQUE (clinic_id, code),
    FOREIGN KEY (clinic_id, specialty_id) REFERENCES odonto.specialties(clinic_id, id)
);
CREATE TABLE odonto.procedure_dentists (
    clinic_id uuid NOT NULL, procedure_id uuid NOT NULL, dentist_id uuid NOT NULL,
    PRIMARY KEY (clinic_id, procedure_id, dentist_id),
    FOREIGN KEY (clinic_id, procedure_id) REFERENCES odonto.procedures(clinic_id, id),
    FOREIGN KEY (clinic_id, dentist_id) REFERENCES odonto.dentists(clinic_id, id)
);
