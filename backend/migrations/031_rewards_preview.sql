CREATE TABLE reward_settings (
 id boolean PRIMARY KEY CHECK(id),
 enabled boolean NOT NULL DEFAULT false,
 daily_spin_limit integer NOT NULL DEFAULT 1
   CHECK(daily_spin_limit BETWEEN 1 AND 5),
 spin_points integer NOT NULL DEFAULT 10
   CHECK(spin_points BETWEEN 1 AND 100),
 checkin_points integer NOT NULL DEFAULT 5
   CHECK(checkin_points BETWEEN 1 AND 100)
);

INSERT INTO reward_settings(id) VALUES(true);

CREATE TABLE reward_promos (
 code text PRIMARY KEY
   CHECK(code ~ '^[A-Z0-9_-]{3,32}$'),
 points integer NOT NULL
   CHECK(points BETWEEN 1 AND 100),
 enabled boolean NOT NULL DEFAULT false,
 expires_at timestamptz NOT NULL,
 max_uses integer NOT NULL
   CHECK(max_uses BETWEEN 1 AND 10000)
);

CREATE TABLE reward_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 customer_id uuid NOT NULL REFERENCES customers(id),
 kind text NOT NULL
   CHECK(kind IN ('spin','checkin','promo')),
 points integer NOT NULL
   CHECK(points BETWEEN 1 AND 100),
 reward_day date NOT NULL,
 promo_code text REFERENCES reward_promos(code),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK((kind='promo')=(promo_code IS NOT NULL))
);

CREATE INDEX reward_events_customer_idx
 ON reward_events(customer_id,created_at DESC);

CREATE UNIQUE INDEX reward_checkin_once_idx
 ON reward_events(customer_id,reward_day)
 WHERE kind='checkin';

CREATE UNIQUE INDEX reward_promo_once_idx
 ON reward_events(customer_id,promo_code)
 WHERE kind='promo';
