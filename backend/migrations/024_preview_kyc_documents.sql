CREATE TABLE preview_kyc_documents (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    kyc_id uuid NOT NULL REFERENCES dev_kyc(id),
    document_slot text NOT NULL CHECK (
        document_slot IN (
            'passport',
            'id_front',
            'id_back'
        )
    ),
    mime_type text NOT NULL CHECK (
        mime_type IN (
            'image/jpeg',
            'image/png',
            'application/pdf'
        )
    ),
    file_sha256 text NOT NULL CHECK (
        file_sha256 ~ '^[0-9a-f]{64}$'
    ),
    file_data bytea NOT NULL CHECK (
        octet_length(file_data)
        BETWEEN 1 AND 5242880
    ),
    sample_only boolean NOT NULL DEFAULT true
        CHECK (sample_only IS TRUE),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(kyc_id, document_slot)
);
