CREATE TABLE notification_consent (
 customer_id uuid NOT NULL REFERENCES customers(id),
 channel text NOT NULL CHECK(channel IN ('sms','push','whatsapp')),
 opted_in boolean NOT NULL DEFAULT false,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(customer_id,channel)
);
CREATE TABLE notification_templates (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 channel text NOT NULL CHECK(channel IN ('sms','push','in_app','whatsapp')),
 language text NOT NULL CHECK(language IN ('en','bn')),
 name text NOT NULL CHECK(char_length(name) BETWEEN 1 AND 100),
 message text NOT NULL CHECK(char_length(message) BETWEEN 1 AND 500),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE notification_preview_history (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 actor_id uuid NOT NULL REFERENCES customers(id),
 template_id uuid REFERENCES notification_templates(id),
 channel text NOT NULL CHECK(channel IN ('sms','push','in_app','whatsapp')),
 status text NOT NULL DEFAULT 'preview_only' CHECK(status='preview_only'),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notification_preview_history_created_idx ON notification_preview_history(created_at);
