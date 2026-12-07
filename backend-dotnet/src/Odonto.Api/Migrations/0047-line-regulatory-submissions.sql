CREATE TABLE odonto.line_regulatory_submissions (
    order_id uuid PRIMARY KEY REFERENCES odonto.phone_line_orders(id),
    clinic_id uuid NOT NULL REFERENCES odonto.clinics(id),
    state text NOT NULL CHECK (state IN ('submitting','checking','rejected','approved','review')),
    bundle_sid text,
    address_sid text,
    submitted_at timestamptz NOT NULL,
    valid_until timestamptz,
    updated_at timestamptz NOT NULL
);

ALTER TABLE odonto.phone_line_orders ADD COLUMN quoted_number text;
ALTER TABLE odonto.phone_line_orders DROP CONSTRAINT phone_line_orders_state_check;
ALTER TABLE odonto.phone_line_orders ADD CHECK (state IN (
    'requested','offered','accepted','stock_unavailable','purchase_declined','purchase_review',
    'simulated','registration_denied','release_pending','released','provisioned'));
