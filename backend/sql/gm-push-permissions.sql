BEGIN;
GRANT SELECT, DELETE ON push_devices TO gm_app;
GRANT INSERT(customer_id,token,session_hash), UPDATE(session_hash,updated_at) ON push_devices TO gm_app;
GRANT SELECT ON notification_consent TO gm_app;
GRANT INSERT(customer_id,channel,opted_in), UPDATE(opted_in,updated_at) ON notification_consent TO gm_app;
COMMIT;
