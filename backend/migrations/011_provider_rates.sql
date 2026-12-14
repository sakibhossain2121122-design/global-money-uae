CREATE TABLE provider_rates (
    provider text PRIMARY KEY
        CHECK (provider IN ('bKash','Nagad','Rocket','Upay','Bank')),
    rate numeric(16,6) CHECK (rate > 0),
    fee_aed numeric(16,2) NOT NULL DEFAULT 0 CHECK (fee_aed >= 0),
    min_aed numeric(16,2) NOT NULL DEFAULT 1 CHECK (min_aed > 0),
    max_aed numeric(16,2) NOT NULL DEFAULT 1000,
    enabled boolean NOT NULL DEFAULT false,
    logo_url text,
    updated_by uuid REFERENCES customers(id),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (max_aed >= min_aed),
    CHECK (NOT enabled OR rate IS NOT NULL)
);

INSERT INTO provider_rates(provider)
VALUES ('bKash'),('Nagad'),('Rocket'),('Upay'),('Bank');
