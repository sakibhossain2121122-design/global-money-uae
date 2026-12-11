ALTER TABLE staging_payment_accounts
ADD COLUMN sample_qr_enabled BOOLEAN NOT NULL DEFAULT FALSE;
