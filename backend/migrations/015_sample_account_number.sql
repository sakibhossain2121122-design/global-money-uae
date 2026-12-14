ALTER TABLE staging_payment_accounts
ADD COLUMN sample_account_number TEXT
CHECK (
    sample_account_number IS NULL
    OR sample_account_number ~ '^TEST-[0-9]{6,20}$'
);
