CREATE TABLE eps_settings (
 id boolean PRIMARY KEY CHECK(id),

 master_enabled boolean NOT NULL DEFAULT false,
 card_enabled boolean NOT NULL DEFAULT false,

 visa_enabled boolean NOT NULL DEFAULT false,
 mastercard_enabled boolean NOT NULL DEFAULT false,
 amex_enabled boolean NOT NULL DEFAULT false,

 updated_at timestamptz NOT NULL DEFAULT now(),
 updated_by uuid REFERENCES customers(id)
);

INSERT INTO eps_settings(id) VALUES(true);
