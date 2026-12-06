ALTER TABLE odonto.notifications ADD COLUMN billing_due_on date;

CREATE UNIQUE INDEX notifications_billing_due_unique
    ON odonto.notifications (clinic_id,user_id,kind,billing_due_on)
    WHERE billing_due_on IS NOT NULL;
