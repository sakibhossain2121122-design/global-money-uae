CREATE TABLE push_devices (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 customer_id uuid NOT NULL REFERENCES customers(id),
 token text NOT NULL UNIQUE CHECK(char_length(token) BETWEEN 20 AND 4096),
 session_hash text NOT NULL CHECK(char_length(session_hash)=64),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX push_devices_customer_idx ON push_devices(customer_id);
