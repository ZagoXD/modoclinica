ALTER TABLE odonto.users
    ADD COLUMN totp_secret text,
    ADD COLUMN totp_last_step bigint;

CREATE TABLE odonto.mfa_challenges (
    user_id uuid PRIMARY KEY REFERENCES odonto.users(id),
    token_hash text NOT NULL UNIQUE,
    enrollment_secret text,
    expires_at timestamptz NOT NULL
);

CREATE TABLE odonto.mfa_recovery_codes (
    user_id uuid NOT NULL REFERENCES odonto.users(id),
    code_hash text NOT NULL,
    PRIMARY KEY (user_id, code_hash)
);
