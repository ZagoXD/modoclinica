ALTER TABLE odonto.clinics
    ADD COLUMN address text,
    ADD COLUMN city text,
    ADD COLUMN uf text,
    ADD COLUMN postal_code text,
    ADD COLUMN phone text,
    ADD COLUMN description text,
    ADD COLUMN booking_instructions text,
    ADD COLUMN cancellation_policy text,
    ADD COLUMN slot_minutes int NOT NULL DEFAULT 30 CHECK (slot_minutes BETWEEN 5 AND 240),
    ADD COLUMN buffer_before int NOT NULL DEFAULT 0 CHECK (buffer_before BETWEEN 0 AND 240),
    ADD COLUMN buffer_after int NOT NULL DEFAULT 0 CHECK (buffer_after BETWEEN 0 AND 240);

CREATE TABLE odonto.units (
    id uuid PRIMARY KEY,
    clinic_id uuid NOT NULL REFERENCES odonto.clinics(id),
    code text NOT NULL,
    name text NOT NULL,
    address text NOT NULL,
    city text NOT NULL,
    uf text NOT NULL,
    postal_code text,
    phone text,
    active boolean NOT NULL,
    UNIQUE (clinic_id, id),
    UNIQUE (clinic_id, code)
);
CREATE INDEX units_list ON odonto.units(clinic_id, name, id);

CREATE TABLE odonto.unit_hours (
    clinic_id uuid NOT NULL,
    unit_id uuid NOT NULL,
    weekday int NOT NULL CHECK (weekday BETWEEN 1 AND 7),
    opens int,
    closes int,
    PRIMARY KEY (clinic_id, unit_id, weekday),
    FOREIGN KEY (clinic_id, unit_id) REFERENCES odonto.units(clinic_id, id),
    CHECK ((opens IS NULL AND closes IS NULL) OR
           (opens IS NOT NULL AND closes IS NOT NULL AND
            opens BETWEEN 0 AND 1439 AND closes BETWEEN opens + 1 AND 1440))
);
CREATE TABLE odonto.unit_exceptions (
    clinic_id uuid NOT NULL,
    unit_id uuid NOT NULL,
    day date NOT NULL,
    opens int,
    closes int,
    PRIMARY KEY (clinic_id, unit_id, day),
    FOREIGN KEY (clinic_id, unit_id) REFERENCES odonto.units(clinic_id, id),
    CHECK ((opens IS NULL AND closes IS NULL) OR
           (opens IS NOT NULL AND closes IS NOT NULL AND
            opens BETWEEN 0 AND 1439 AND closes BETWEEN opens + 1 AND 1440))
);
