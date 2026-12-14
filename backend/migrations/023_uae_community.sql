CREATE TABLE uae_community_settings (
 id boolean PRIMARY KEY DEFAULT true CHECK(id),
 enabled boolean NOT NULL DEFAULT false,
 customer_posting boolean NOT NULL DEFAULT false,
 moderation_required boolean NOT NULL DEFAULT true,
 name_en text NOT NULL DEFAULT 'UAE Premier Community',
 name_bn text NOT NULL DEFAULT 'ইউএই প্রিমিয়ার কমিউনিটি',
 welcome_en text NOT NULL DEFAULT 'Welcome to UAE Community',
 welcome_bn text NOT NULL DEFAULT 'ইউএই কমিউনিটিতে স্বাগতম',
 updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO uae_community_settings(id)
VALUES(true);

CREATE TABLE uae_community_members (
 customer_id uuid PRIMARY KEY REFERENCES customers(id),
 blocked boolean NOT NULL DEFAULT false,
 muted boolean NOT NULL DEFAULT false,
 joined_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE uae_community_messages (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 sender_id uuid NOT NULL REFERENCES customers(id),
 sender_type text NOT NULL
 CHECK(sender_type IN ('customer','admin')),
 language text NOT NULL DEFAULT 'en'
 CHECK(language IN ('en','bn')),
 message text NOT NULL
 CHECK(char_length(message) BETWEEN 1 AND 2000),
 status text NOT NULL DEFAULT 'pending'
 CHECK(status IN (
 'pending','published','rejected','hidden'
 )),
 announcement boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX uae_community_messages_status_idx
ON uae_community_messages(status,created_at);

CREATE INDEX uae_community_messages_sender_idx
ON uae_community_messages(sender_id,created_at);
