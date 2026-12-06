ALTER TABLE odonto.checkout_attempts ADD COLUMN site_monthly_cents integer
    CHECK (site_monthly_cents > 0 AND site_monthly_cents < amount_cents);

ALTER TABLE odonto.subscriptions ADD COLUMN test_site_paid_until date;

ALTER TABLE odonto.clinic_sites ADD COLUMN legacy_entitled_hostname text;

UPDATE odonto.clinic_sites SET legacy_entitled_hostname=hostname
WHERE hostname IN ('clinica-piloto.modoclinica.com','clinica.pokenathso.com.br')
  AND published_at IS NOT NULL;
