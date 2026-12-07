CREATE INDEX IF NOT EXISTS sessions_expiry ON odonto.sessions(expires_at);
CREATE INDEX IF NOT EXISTS account_links_expiry ON odonto.account_links(expires_at);
CREATE INDEX IF NOT EXISTS mfa_challenges_expiry ON odonto.mfa_challenges(expires_at);
CREATE INDEX IF NOT EXISTS privacy_exports_expiry ON odonto.privacy_exports(expires_at);
CREATE INDEX IF NOT EXISTS recovery_requests_age ON odonto.recovery_requests(requested_at, id);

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
END
$$;
