CREATE TABLE odonto.whatsapp_quota_accounts (
    clinic_id uuid PRIMARY KEY REFERENCES odonto.clinics(id) ON DELETE CASCADE,
    subaccount text NOT NULL UNIQUE CHECK (subaccount ~ '^fixture-[a-z0-9-]{3,64}$'),
    paused boolean NOT NULL DEFAULT false
);

CREATE TABLE odonto.whatsapp_quota_cycles (
    clinic_id uuid NOT NULL REFERENCES odonto.whatsapp_quota_accounts(clinic_id) ON DELETE CASCADE,
    id uuid NOT NULL,
    starts_at timestamptz NOT NULL,
    ends_at timestamptz NOT NULL,
    capacity integer NOT NULL CHECK (capacity BETWEEN 1 AND 800),
    CHECK (starts_at < ends_at),
    PRIMARY KEY (clinic_id,id),
    EXCLUDE USING gist (clinic_id WITH =, tstzrange(starts_at,ends_at,'[)') WITH &&)
);

ALTER TABLE odonto.whatsapp_jobs
    ADD UNIQUE (clinic_id,id),
    DROP CONSTRAINT whatsapp_jobs_state_check,
    ADD CHECK (state IN ('pending','superseded','sending','simulated','accepted','delivered','failed','review','quota_blocked'));

CREATE TABLE odonto.whatsapp_quota_reservations (
    clinic_id uuid NOT NULL,
    cycle_id uuid NOT NULL,
    job_id bigint NOT NULL,
    state text NOT NULL CHECK (state IN ('held','accepted','released')),
    cost_microusd bigint CHECK (cost_microusd BETWEEN 0 AND 100000000000),
    statement_ref text,
    reserved_at timestamptz NOT NULL,
    PRIMARY KEY (clinic_id,job_id),
    UNIQUE (clinic_id,statement_ref),
    FOREIGN KEY (clinic_id,job_id) REFERENCES odonto.whatsapp_jobs(clinic_id,id) ON DELETE CASCADE,
    FOREIGN KEY (clinic_id,cycle_id) REFERENCES odonto.whatsapp_quota_cycles(clinic_id,id) ON DELETE CASCADE,
    CHECK ((cost_microusd IS NULL) = (statement_ref IS NULL)),
    CHECK (state <> 'held' OR cost_microusd IS NULL)
);

CREATE INDEX whatsapp_quota_reservations_cycle ON odonto.whatsapp_quota_reservations (clinic_id,cycle_id,state);

CREATE FUNCTION odonto.reserve_whatsapp_quota(tenant uuid, job bigint, moment timestamptz)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE
    account_paused boolean;
    current_cycle odonto.whatsapp_quota_cycles;
    current_state text;
BEGIN
    SELECT state INTO current_state FROM odonto.whatsapp_quota_reservations
    WHERE clinic_id=tenant AND job_id=job;
    IF FOUND THEN
        RETURN CASE WHEN current_state='held' THEN 'retained' ELSE current_state END;
    END IF;

    SELECT paused INTO account_paused FROM odonto.whatsapp_quota_accounts
    WHERE clinic_id=tenant FOR UPDATE;
    IF NOT FOUND THEN
        RETURN 'unmetered';
    END IF;
    IF account_paused THEN
        RETURN 'blocked';
    END IF;

    -- PostgreSQL serializes claims here before reading the current ledger.
    SELECT * INTO current_cycle FROM odonto.whatsapp_quota_cycles
    WHERE clinic_id=tenant AND starts_at<=moment AND moment<ends_at FOR UPDATE;
    IF NOT FOUND THEN
        RETURN 'blocked';
    END IF;

    SELECT state INTO current_state FROM odonto.whatsapp_quota_reservations
    WHERE clinic_id=tenant AND job_id=job;
    IF FOUND THEN
        RETURN CASE WHEN current_state='held' THEN 'retained' ELSE current_state END;
    END IF;
    IF (SELECT count(*) FROM odonto.whatsapp_quota_reservations
        WHERE clinic_id=tenant AND cycle_id=current_cycle.id AND state<>'released') >= current_cycle.capacity THEN
        RETURN 'blocked';
    END IF;

    INSERT INTO odonto.whatsapp_quota_reservations (clinic_id,cycle_id,job_id,state,reserved_at)
    VALUES (tenant,current_cycle.id,job,'held',moment);
    RETURN 'held';
END;
$$;
