CREATE TABLE odonto.checkout_plan_upgrades (
    checkout_id uuid PRIMARY KEY REFERENCES odonto.checkout_attempts(id),
    clinic_id uuid NOT NULL REFERENCES odonto.clinics(id),
    offer_version integer NOT NULL,
    plan text NOT NULL CHECK (plan IN ('solo','clinic')),
    amount_cents integer NOT NULL CHECK (amount_cents > 0),
    site_monthly_cents integer CHECK (site_monthly_cents > 0),
    state text NOT NULL CHECK (state IN ('pending','review','scheduled','applied')),
    requested_at timestamptz NOT NULL,
    applied_at timestamptz
);

ALTER TABLE odonto.checkout_test_payments ADD COLUMN plan text CHECK (plan IN ('solo','clinic'));
ALTER TABLE odonto.checkout_test_payments ADD COLUMN amount_cents integer CHECK (amount_cents > 0);
ALTER TABLE odonto.checkout_test_payments ADD COLUMN site_monthly_cents integer;

UPDATE odonto.checkout_test_payments p
SET plan=a.plan,amount_cents=a.amount_cents,site_monthly_cents=a.site_monthly_cents
FROM odonto.checkout_attempts a WHERE a.id=p.checkout_id;
