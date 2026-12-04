CREATE TABLE odonto.notifications (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    clinic_id uuid NOT NULL, user_id uuid NOT NULL, appointment_id uuid,
    kind text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), read_at timestamptz,
    FOREIGN KEY (clinic_id,user_id) REFERENCES odonto.users(clinic_id,id),
    FOREIGN KEY (clinic_id,appointment_id) REFERENCES odonto.appointments(clinic_id,id)
);
CREATE INDEX notifications_user ON odonto.notifications(clinic_id,user_id,id DESC);
