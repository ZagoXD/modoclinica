ALTER TABLE odonto.checkout_provider_inbox
    ADD COLUMN topic text NOT NULL DEFAULT 'subscription_authorized_payment'
        CHECK (topic IN ('subscription_authorized_payment', 'subscription_preapproval'));
ALTER TABLE odonto.checkout_provider_inbox DROP CONSTRAINT checkout_provider_inbox_pkey;
ALTER TABLE odonto.checkout_provider_inbox ADD PRIMARY KEY (topic, resource_id);

ALTER TABLE odonto.checkout_attempts DROP CONSTRAINT checkout_attempts_state_check;
ALTER TABLE odonto.checkout_attempts ADD CHECK (
    state IN ('creating','pending','review','approved','rejected','cancelled'));
