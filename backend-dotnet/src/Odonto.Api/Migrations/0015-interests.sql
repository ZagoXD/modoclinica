CREATE TABLE odonto.interests (
    id uuid PRIMARY KEY, name text NOT NULL, clinic text NOT NULL,
    protected_email text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX interests_created_at ON odonto.interests(created_at DESC,id);
