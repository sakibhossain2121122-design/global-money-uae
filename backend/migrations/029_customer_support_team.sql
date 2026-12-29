CREATE TABLE customer_support_team (
    customer_id UUID NOT NULL
        REFERENCES customers(id) ON DELETE CASCADE,
    officer_role TEXT NOT NULL CHECK (
        officer_role IN (
            'administrator',
            'relationship_manager',
            'accounts_officer'
        )
    ),
    officer_name TEXT NOT NULL,
    whatsapp_number TEXT,
    photo_url TEXT,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY(customer_id, officer_role)
);

CREATE TABLE customer_private_support_group (
    customer_id UUID PRIMARY KEY
        REFERENCES customers(id) ON DELETE CASCADE,
    invite_url TEXT,
    welcome_message TEXT NOT NULL DEFAULT '',
    active BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);


CREATE UNIQUE INDEX gm265_unique_private_group
ON customer_private_support_group(invite_url)
WHERE invite_url IS NOT NULL;
