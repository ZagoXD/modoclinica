ALTER TABLE odonto.phone_line_orders
    DROP CONSTRAINT phone_line_orders_state_check,
    ADD CHECK (state IN (
        'requested','offered','accepted','stock_unavailable','purchase_declined','purchase_review',
        'simulated','registration_denied','release_pending','released'
    )),
    ADD CHECK (state IN ('requested','released') OR
        (offer_version > 0 AND monthly_cents IS NOT NULL AND setup_cents IS NOT NULL AND expires_at IS NOT NULL));

CREATE TABLE odonto.phone_line_simulator_purchases (
    order_id uuid PRIMARY KEY REFERENCES odonto.phone_line_orders(id) ON DELETE CASCADE,
    reference text NOT NULL UNIQUE,
    registration_denied boolean NOT NULL,
    release_result text NOT NULL CHECK (release_result IN ('normal','timeout_before_release','timeout_after_release')),
    released boolean NOT NULL DEFAULT false
);

INSERT INTO odonto.phone_line_simulator_purchases (order_id,reference,registration_denied,release_result,released)
SELECT id,provider_reference,false,'normal',state='released' FROM odonto.phone_line_orders
WHERE provider_reference IS NOT NULL;
