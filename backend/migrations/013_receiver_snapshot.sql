ALTER TABLE service_requests
ADD COLUMN receiver_name_snapshot text,
ADD COLUMN receiver_account_snapshot text,
ADD COLUMN receiver_bank_snapshot text;

ALTER TABLE service_requests
ADD CONSTRAINT receiver_snapshot_complete CHECK (
    (
        receiver_name_snapshot IS NULL
        AND receiver_account_snapshot IS NULL
        AND receiver_bank_snapshot IS NULL
    )
    OR
    (
        request_type = 'send_money'
        AND receiver_name_snapshot IS NOT NULL
        AND receiver_account_snapshot IS NOT NULL
    )
);
