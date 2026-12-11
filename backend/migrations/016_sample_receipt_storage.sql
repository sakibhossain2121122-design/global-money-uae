ALTER TABLE deposit_requests
ADD COLUMN sample_receipt_image BYTEA,
ADD COLUMN sample_receipt_mime TEXT,
ADD CONSTRAINT sample_receipt_storage_check
CHECK (
  (
    sample_receipt_image IS NULL
    AND sample_receipt_mime IS NULL
  )
  OR
  (
    fixture_only IS TRUE
    AND sample_receipt_image IS NOT NULL
    AND sample_receipt_mime IS NOT NULL
    AND sample_receipt_mime IN (
      'image/jpeg',
      'image/png'
    )
    AND octet_length(sample_receipt_image)
      BETWEEN 1 AND 5242880
  )
);
