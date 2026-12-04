CREATE TABLE odonto.price_tables (
    id uuid PRIMARY KEY, clinic_id uuid NOT NULL REFERENCES odonto.clinics(id),
    name text NOT NULL, scope text NOT NULL CHECK (scope IN ('clinic','unit','dentist','insurance')),
    unit_id uuid, dentist_id uuid, plan_id uuid, active boolean NOT NULL,
    UNIQUE (clinic_id, id),
    FOREIGN KEY (clinic_id, unit_id) REFERENCES odonto.units(clinic_id, id),
    FOREIGN KEY (clinic_id, dentist_id) REFERENCES odonto.dentists(clinic_id, id),
    FOREIGN KEY (clinic_id, plan_id) REFERENCES odonto.insurance_plans(clinic_id, id),
    CHECK ((scope='unit') = (unit_id IS NOT NULL) AND
           (scope='dentist') = (dentist_id IS NOT NULL) AND
           (scope='insurance') = (plan_id IS NOT NULL))
);
CREATE TABLE odonto.price_lines (
    clinic_id uuid NOT NULL, table_id uuid NOT NULL, procedure_id uuid NOT NULL,
    amount numeric(12,2) NOT NULL CHECK (amount >= 0),
    duration int CHECK (duration BETWEEN 1 AND 1440), active boolean NOT NULL,
    effective boolean NOT NULL, scope text NOT NULL, scope_id uuid NOT NULL,
    PRIMARY KEY (clinic_id, table_id, procedure_id),
    FOREIGN KEY (clinic_id, table_id) REFERENCES odonto.price_tables(clinic_id,id),
    FOREIGN KEY (clinic_id, procedure_id) REFERENCES odonto.procedures(clinic_id,id)
);
CREATE UNIQUE INDEX effective_price ON odonto.price_lines (clinic_id, scope, scope_id, procedure_id)
WHERE effective;

CREATE FUNCTION odonto.set_line_scope() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    SELECT NEW.active AND active, scope, coalesce(unit_id,dentist_id,plan_id,clinic_id)
    INTO NEW.effective, NEW.scope, NEW.scope_id
    FROM odonto.price_tables WHERE clinic_id=NEW.clinic_id AND id=NEW.table_id;
    RETURN NEW;
END
$$;
CREATE TRIGGER price_line_scope BEFORE INSERT OR UPDATE ON odonto.price_lines
FOR EACH ROW EXECUTE FUNCTION odonto.set_line_scope();

CREATE FUNCTION odonto.sync_price_table() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE odonto.price_lines SET active=active WHERE clinic_id=NEW.clinic_id AND table_id=NEW.id;
    RETURN NEW;
END
$$;
CREATE TRIGGER price_table_scope AFTER UPDATE OF scope,unit_id,dentist_id,plan_id,active ON odonto.price_tables
FOR EACH ROW EXECUTE FUNCTION odonto.sync_price_table();
