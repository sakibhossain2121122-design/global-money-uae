CREATE TABLE customer_announcements (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 customer_id uuid NOT NULL REFERENCES customers(id),
 message text NOT NULL CHECK (char_length(btrim(message)) BETWEEN 1 AND 500),
 created_at timestamptz NOT NULL DEFAULT now(),
 read_at timestamptz
);
CREATE INDEX customer_announcements_customer_idx
 ON customer_announcements(customer_id, created_at DESC, id DESC);
