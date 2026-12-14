
ALTER TABLE service_requests
ADD COLUMN provider_snapshot text
CHECK (provider_snapshot IN
('bKash','Nagad','Rocket','Upay','Bank')),
ADD COLUMN rate_snapshot numeric(16,6)
CHECK (rate_snapshot > 0),
ADD COLUMN fee_aed_snapshot numeric(16,2)
CHECK (fee_aed_snapshot >= 0),
ADD COLUMN receiver_bdt numeric(20,2)
CHECK (receiver_bdt > 0);

ALTER TABLE service_requests
ADD CONSTRAINT provider_snapshot_complete
CHECK (
num_nonnulls(provider_snapshot,rate_snapshot,
fee_aed_snapshot,receiver_bdt)=0
OR (
num_nonnulls(provider_snapshot,rate_snapshot,
fee_aed_snapshot,receiver_bdt)=4
AND request_type='send_money'
AND receiver_bdt=round(amount_aed*rate_snapshot,2)
)
);
