ALTER TABLE odonto.sessions ADD COLUMN remember boolean NOT NULL DEFAULT false;
ALTER TABLE odonto.mfa_challenges ADD COLUMN remember boolean NOT NULL DEFAULT false;
