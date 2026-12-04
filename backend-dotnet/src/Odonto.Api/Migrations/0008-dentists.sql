CREATE TABLE odonto.specialties (
    id uuid PRIMARY KEY,
    clinic_id uuid NOT NULL REFERENCES odonto.clinics(id),
    name text NOT NULL,
    active boolean NOT NULL DEFAULT true,
    UNIQUE (clinic_id, id)
);
CREATE UNIQUE INDEX specialties_name ON odonto.specialties (clinic_id, lower(name));

CREATE TABLE odonto.dentists (
    id uuid PRIMARY KEY,
    clinic_id uuid NOT NULL REFERENCES odonto.clinics(id),
    name text NOT NULL,
    cro text,
    cro_uf text,
    email text,
    phone text,
    state text NOT NULL CHECK (state IN ('draft','active','inactive')),
    buffer_before int NOT NULL DEFAULT 0 CHECK (buffer_before BETWEEN 0 AND 240),
    buffer_after int NOT NULL DEFAULT 0 CHECK (buffer_after BETWEEN 0 AND 240),
    UNIQUE (clinic_id, id),
    CHECK (state <> 'active' OR (cro IS NOT NULL AND cro_uf IS NOT NULL))
);
CREATE UNIQUE INDEX dentists_cro ON odonto.dentists (clinic_id, cro_uf, cro)
WHERE cro IS NOT NULL AND cro_uf IS NOT NULL;

ALTER TABLE odonto.users ADD CONSTRAINT users_dentist_in_clinic
FOREIGN KEY (clinic_id, dentist_id) REFERENCES odonto.dentists(clinic_id, id);

CREATE TABLE odonto.dentist_specialties (
    clinic_id uuid NOT NULL,
    dentist_id uuid NOT NULL,
    specialty_id uuid NOT NULL,
    PRIMARY KEY (clinic_id, dentist_id, specialty_id),
    FOREIGN KEY (clinic_id, dentist_id) REFERENCES odonto.dentists(clinic_id, id),
    FOREIGN KEY (clinic_id, specialty_id) REFERENCES odonto.specialties(clinic_id, id)
);

CREATE TABLE odonto.dentist_units (
    clinic_id uuid NOT NULL,
    dentist_id uuid NOT NULL,
    unit_id uuid NOT NULL,
    room text,
    PRIMARY KEY (clinic_id, dentist_id, unit_id),
    FOREIGN KEY (clinic_id, dentist_id) REFERENCES odonto.dentists(clinic_id, id),
    FOREIGN KEY (clinic_id, unit_id) REFERENCES odonto.units(clinic_id, id)
);

CREATE TABLE odonto.dentist_hours (
    clinic_id uuid NOT NULL,
    dentist_id uuid NOT NULL,
    unit_id uuid NOT NULL,
    weekday int NOT NULL CHECK (weekday BETWEEN 1 AND 7),
    opens int NOT NULL,
    closes int NOT NULL,
    step int NOT NULL CHECK (step BETWEEN 5 AND 240),
    PRIMARY KEY (clinic_id, dentist_id, unit_id, weekday),
    FOREIGN KEY (clinic_id, dentist_id, unit_id) REFERENCES odonto.dentist_units(clinic_id, dentist_id, unit_id),
    CHECK (opens BETWEEN 0 AND 1439 AND closes BETWEEN opens + 1 AND 1440)
);
