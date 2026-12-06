CREATE TABLE odonto.billing_profiles (
    clinic_id uuid PRIMARY KEY REFERENCES odonto.subscriptions(clinic_id),
    protected_profile text NOT NULL,
    updated_at timestamptz NOT NULL
);

ALTER TABLE odonto.checkout_attempts ADD COLUMN protected_billing_profile text;
