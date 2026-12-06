CREATE INDEX checkout_attempts_recovery_due ON odonto.checkout_attempts (reconcile_after, id)
    WHERE provider_id IS NULL AND state IN ('creating','review');
