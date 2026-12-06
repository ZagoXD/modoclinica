ALTER TABLE odonto.whatsapp_jobs
    ADD COLUMN attempts smallint NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    ADD COLUMN invalidated_at timestamptz;

UPDATE odonto.whatsapp_jobs SET attempts=1 WHERE reserved_at IS NOT NULL;

CREATE INDEX whatsapp_jobs_in_flight ON odonto.whatsapp_jobs (reserved_at)
    WHERE state='sending';
