ALTER TABLE odonto.sessions ADD COLUMN last_seen_at timestamptz;
UPDATE odonto.sessions SET last_seen_at = created_at;
ALTER TABLE odonto.sessions ALTER COLUMN last_seen_at SET NOT NULL;
ALTER TABLE odonto.sessions ALTER COLUMN last_seen_at SET DEFAULT now();
