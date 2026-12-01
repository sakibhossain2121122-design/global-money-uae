ALTER TABLE deposit_requests
DROP CONSTRAINT sample_receipt_storage_check,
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
      'image/png',
      'image/webp'
    )
    AND octet_length(sample_receipt_image)
      BETWEEN 1 AND 10485760
  )
);
