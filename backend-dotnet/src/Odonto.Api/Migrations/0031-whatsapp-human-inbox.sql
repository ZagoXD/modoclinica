CREATE TABLE odonto.whatsapp_inbox (
    id uuid PRIMARY KEY,
    clinic_id uuid NOT NULL REFERENCES odonto.clinics(id),
    message_sid text NOT NULL,
    kind text NOT NULL CHECK (kind IN ('message','confirmation_review')),
    protected_message text NOT NULL,
    received_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL CHECK (expires_at > received_at),
    resolved_at timestamptz CHECK (resolved_at >= received_at),
    UNIQUE (clinic_id,message_sid)
);

CREATE INDEX whatsapp_inbox_open ON odonto.whatsapp_inbox (clinic_id,received_at,id)
    WHERE resolved_at IS NULL;
CREATE INDEX whatsapp_inbox_expiry ON odonto.whatsapp_inbox (expires_at);

CREATE OR REPLACE FUNCTION odonto.purge_transient_data(cutoff timestamptz)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM odonto.sessions WHERE token_hash IN (
        SELECT token_hash FROM odonto.sessions WHERE expires_at <= cutoff
        ORDER BY expires_at LIMIT 500 FOR UPDATE SKIP LOCKED
    );
    DELETE FROM odonto.account_links WHERE token_hash IN (
        SELECT token_hash FROM odonto.account_links WHERE expires_at <= cutoff
        ORDER BY expires_at LIMIT 500 FOR UPDATE SKIP LOCKED
    );
    DELETE FROM odonto.mfa_challenges WHERE user_id IN (
        SELECT user_id FROM odonto.mfa_challenges WHERE expires_at <= cutoff
        ORDER BY expires_at LIMIT 500 FOR UPDATE SKIP LOCKED
    );
    DELETE FROM odonto.privacy_exports WHERE request_id IN (
        SELECT request_id FROM odonto.privacy_exports WHERE expires_at <= cutoff
        ORDER BY expires_at LIMIT 500 FOR UPDATE SKIP LOCKED
    );
    DELETE FROM odonto.recovery_requests WHERE id IN (
        SELECT id FROM odonto.recovery_requests WHERE requested_at <= cutoff - interval '1 hour'
        ORDER BY requested_at LIMIT 500 FOR UPDATE SKIP LOCKED
    );
    DELETE FROM odonto.mail_outbox WHERE id IN (
        SELECT id FROM odonto.mail_outbox WHERE expires_at <= cutoff
        ORDER BY expires_at LIMIT 500 FOR UPDATE SKIP LOCKED
    );
    DELETE FROM odonto.whatsapp_inbox WHERE id IN (
        SELECT id FROM odonto.whatsapp_inbox WHERE expires_at <= cutoff
        ORDER BY expires_at LIMIT 500 FOR UPDATE SKIP LOCKED
    );
END
$$;
