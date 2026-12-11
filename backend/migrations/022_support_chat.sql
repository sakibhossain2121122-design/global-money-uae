
CREATE TABLE support_chat_settings (
 id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
 chatbot_enabled BOOLEAN NOT NULL DEFAULT FALSE,
 live_chat_enabled BOOLEAN NOT NULL DEFAULT FALSE,
 whatsapp_enabled BOOLEAN NOT NULL DEFAULT FALSE,
 group_enabled BOOLEAN NOT NULL DEFAULT FALSE,
 hotline_enabled BOOLEAN NOT NULL DEFAULT FALSE,
 whatsapp_number TEXT,
 hotline_number TEXT,
 group_url TEXT,
 welcome_message TEXT NOT NULL
 DEFAULT 'Welcome to GLOBAL MONEY UAE Support',
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO support_chat_settings(id) VALUES(TRUE);

CREATE TABLE support_chat_replies (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 keyword TEXT NOT NULL,
 reply TEXT NOT NULL,
 language TEXT NOT NULL DEFAULT 'en'
 CHECK(language IN ('en','bn')),
 enabled BOOLEAN NOT NULL DEFAULT FALSE,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE support_chat_conversations (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 customer_id UUID NOT NULL REFERENCES customers(id),
 agent_id UUID REFERENCES customers(id),
 status TEXT NOT NULL DEFAULT 'open'
 CHECK(status IN ('open','waiting','closed')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE support_chat_messages (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 conversation_id UUID NOT NULL
 REFERENCES support_chat_conversations(id),
 sender_id UUID REFERENCES customers(id),
 sender_type TEXT NOT NULL
 CHECK(sender_type IN ('customer','agent','bot')),
 message TEXT NOT NULL
 CHECK(char_length(message) BETWEEN 1 AND 2000),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 CHECK(
 (sender_type='bot' AND sender_id IS NULL)
 OR
 (sender_type IN ('customer','agent')
 AND sender_id IS NOT NULL)
 )
);

CREATE INDEX support_chat_customer_idx
ON support_chat_conversations(customer_id);

CREATE INDEX support_chat_messages_idx
ON support_chat_messages(conversation_id,created_at);
