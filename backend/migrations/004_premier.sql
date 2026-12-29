CREATE TABLE premier_groups (
 customer_id uuid PRIMARY KEY REFERENCES customers(id),
 invitation text UNIQUE NOT NULL CHECK (invitation ~ '^https://chat[.]whatsapp[.]com/[a-zA-Z0-9_-]{22}$')
);
CREATE TABLE premier_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 customer_id uuid NOT NULL REFERENCES customers(id),
 sender_id uuid NOT NULL REFERENCES customers(id),
 officer text NOT NULL CHECK (officer IN ('Administrator','Relationship Manager','Accounts Officer')),
 message text NOT NULL CHECK (length(message) BETWEEN 1 AND 2000),
 created_at timestamptz NOT NULL DEFAULT now(),
 read_at timestamptz
);
CREATE INDEX premier_thread ON premier_events(customer_id,id DESC);
CREATE TABLE premier_devices (
 session_hash text PRIMARY KEY REFERENCES sessions(token_hash) ON DELETE CASCADE,
 device_token text UNIQUE NOT NULL
);
