CREATE TABLE catalog_logos (
    category text NOT NULL
        CHECK (category IN ('uae','bd')),
    catalog_key text NOT NULL,
    image_data bytea NOT NULL,
    mime_type text NOT NULL
        CHECK (mime_type IN (
            'image/png',
            'image/jpeg',
            'image/webp'
        )),
    enabled boolean NOT NULL DEFAULT true,
    updated_by uuid REFERENCES customers(id),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (category,catalog_key),
    CHECK (
        octet_length(image_data)
        BETWEEN 1 AND 1048576
    )
);
