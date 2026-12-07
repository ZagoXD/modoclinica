ALTER TABLE odonto.subscriptions ADD COLUMN test_paid_until date;

ALTER TABLE odonto.checkout_attempts ADD COLUMN reconcile_after timestamptz
    NOT NULL DEFAULT (now() + interval '5 minutes');
CREATE INDEX checkout_attempts_reconciliation_due ON odonto.checkout_attempts (reconcile_after, id)
    WHERE provider_id IS NOT NULL AND state IN ('pending','approved');
