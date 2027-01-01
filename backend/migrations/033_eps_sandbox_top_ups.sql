CREATE TABLE eps_sandbox_top_ups (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 customer_id uuid NOT NULL REFERENCES customers(id),
 request_key uuid NOT NULL,
 merchant_reference text NOT NULL UNIQUE CHECK (merchant_reference ~ '^[0-9]{10,}$'),
 amount_aed_minor integer NOT NULL CHECK (amount_aed_minor BETWEEN 1 AND 10000000),
 amount_bdt_minor integer NOT NULL CHECK (amount_bdt_minor > 0),
 state text NOT NULL DEFAULT 'initializing' CHECK (state IN ('initializing','checkout_unavailable','pending','credited','failed')),
 checkout_url text,
 eps_payment_reference text UNIQUE,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (customer_id, request_key),
 CHECK ((checkout_url IS NOT NULL) = (state IN ('pending','credited','failed'))),
 CHECK ((eps_payment_reference IS NOT NULL) = (state = 'credited'))
);

CREATE UNIQUE INDEX eps_sandbox_one_open_top_up ON eps_sandbox_top_ups(customer_id)
 WHERE state IN ('initializing','pending');
