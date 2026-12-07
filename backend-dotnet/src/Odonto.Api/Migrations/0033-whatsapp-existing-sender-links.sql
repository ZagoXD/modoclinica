CREATE TABLE odonto.whatsapp_sender_links (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    clinic_id uuid NOT NULL REFERENCES odonto.clinics(id) ON DELETE CASCADE,
    sender text NOT NULL CHECK (sender ~ '^\+[1-9][0-9]{7,14}$'),
    source text NOT NULL CHECK (source IN ('clinic_number', 'existing_twilio')),
    state text NOT NULL DEFAULT 'pending' CHECK (state IN
        ('pending', 'verified', 'approved', 'rejected', 'detached')),
    requested_at timestamptz NOT NULL,
    changed_at timestamptz NOT NULL
);

CREATE UNIQUE INDEX whatsapp_sender_links_open_clinic ON odonto.whatsapp_sender_links (clinic_id)
    WHERE state IN ('pending', 'verified', 'approved');
CREATE UNIQUE INDEX whatsapp_sender_links_verified_sender ON odonto.whatsapp_sender_links (sender)
    WHERE state IN ('verified', 'approved');
CREATE INDEX whatsapp_sender_links_clinic_history ON odonto.whatsapp_sender_links (clinic_id, requested_at DESC, id DESC);
