-- Dedicated local/staging database only. No password is created or changed.
BEGIN;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='gm_app') THEN
  CREATE ROLE gm_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT;
 END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='gm_app' AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls))
 OR EXISTS(SELECT 1 FROM pg_auth_members WHERE member='gm_app'::regrole)
 OR EXISTS(SELECT 1 FROM pg_class WHERE relowner='gm_app'::regrole)
 OR EXISTS(SELECT 1 FROM pg_namespace WHERE nspowner='gm_app'::regrole)
 OR EXISTS(SELECT 1 FROM pg_database WHERE datdba='gm_app'::regrole)
 THEN RAISE EXCEPTION 'gm_app must be an unprivileged non-owner role without memberships'; END IF;
END $$;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO gm_app;
DO $$ DECLARE t record; cols text; BEGIN
 FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='public' LOOP
  SELECT string_agg(quote_ident(column_name),',') INTO cols FROM information_schema.columns WHERE table_schema='public' AND table_name=t.tablename;
  EXECUTE format('REVOKE SELECT (%s), INSERT (%s), UPDATE (%s), REFERENCES (%s) ON public.%I FROM gm_app, PUBLIC',cols,cols,cols,cols,t.tablename);
 END LOOP;
END $$;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM gm_app, PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM gm_app, PUBLIC;
GRANT SELECT ON customers,sessions,beneficiaries,wallets,ledger_journals,ledger_entries,transactions,rates,support_tickets,
 payment_methods,deposit_requests,service_requests,service_request_events,service_fees,support_replies,staging_payment_accounts,payout_banks TO gm_app;
GRANT INSERT(email,password_hash,name), UPDATE(name,status) ON customers TO gm_app;
GRANT INSERT(token_hash,customer_id,expires_at),DELETE ON sessions TO gm_app;
GRANT INSERT(customer_id,name,provider,account,bank),DELETE ON beneficiaries TO gm_app;
GRANT INSERT(customer_id,subject,message),UPDATE(status) ON support_tickets TO gm_app;
GRANT INSERT(pair,value),UPDATE(value,updated_at) ON rates TO gm_app;
GRANT INSERT(pair,value,source,effective_at) ON rate_history TO gm_app;
GRANT USAGE ON SEQUENCE rate_history_id_seq TO gm_app;
GRANT INSERT(actor_id,action,target) ON audit_logs TO gm_app;
GRANT SELECT(id,actor_id,action,target,created_at) ON audit_logs TO gm_app;
GRANT USAGE ON SEQUENCE audit_logs_id_seq TO gm_app;
GRANT UPDATE(name,display_order,staging_enabled,updated_at) ON payment_methods TO gm_app;
GRANT INSERT(customer_id,payment_method_id,amount_aed,customer_reference,receipt_fixture_key,fixture_only,idempotency_key),
 UPDATE(status,reviewed_by,reviewed_at,updated_at,transaction_reference,reference_updated_at,reference_updated_by) ON deposit_requests TO gm_app;
GRANT INSERT(customer_id,request_type,amount_aed,beneficiary_id,idempotency_key,customer_note,provider_snapshot,rate_snapshot,fee_aed_snapshot,receiver_bdt),
 UPDATE(status,reviewed_by,reviewed_at,updated_at,transaction_reference,reference_updated_at,reference_updated_by) ON service_requests TO gm_app;
GRANT INSERT(request_id,actor_id,previous_status,new_status) ON service_request_events TO gm_app;
GRANT USAGE ON SEQUENCE service_request_events_id_seq TO gm_app;
GRANT INSERT(service,fixed_aed,percent,enabled,updated_by),UPDATE(fixed_aed,percent,enabled,updated_by,updated_at) ON service_fees TO gm_app;
GRANT INSERT(ticket_id,actor_id,message) ON support_replies TO gm_app;
GRANT INSERT(payment_method_id,label,test_reference,enabled,updated_by),UPDATE(payment_method_id,label,test_reference,enabled,updated_by,updated_at) ON staging_payment_accounts TO gm_app;
GRANT INSERT(name,code,enabled,updated_by),UPDATE(name,code,enabled,updated_by,updated_at) ON payout_banks TO gm_app;
COMMIT;

-- Additive development-edition permissions (separate instance only).
BEGIN;
GRANT SELECT ON dev_enrollments,dev_kyc,dev_balance_events,development_control,service_limits TO gm_app;
GRANT INSERT(uae_mobile) ON customers TO gm_app;
GRANT INSERT(mobile,name,password_hash,code_hash,expires_at),UPDATE(attempts,consumed) ON dev_enrollments TO gm_app;
GRANT INSERT(customer_id,fixture),UPDATE(status,reviewed_by,updated_at) ON dev_kyc TO gm_app;
GRANT INSERT(customer_id,actor_id,delta_minor,reason,idempotency_key) ON dev_balance_events TO gm_app;
GRANT USAGE ON SEQUENCE dev_balance_events_id_seq TO gm_app;
GRANT UPDATE(otp_enabled,kyc_enabled,balance_enabled,maintenance,notice,updated_at) ON development_control TO gm_app;
GRANT INSERT(service,min_aed,max_aed,enabled,updated_by),UPDATE(min_aed,max_aed,enabled,updated_by,updated_at) ON service_limits TO gm_app;
GRANT UPDATE(logo_url) ON payment_methods TO gm_app;
COMMIT;

-- Provider rate permissions
BEGIN;
GRANT SELECT ON public.provider_rates TO gm_app;
GRANT UPDATE(rate,fee_aed,min_aed,max_aed,enabled,logo_url,updated_by,updated_at)
ON public.provider_rates TO gm_app;
COMMIT;


BEGIN;

GRANT INSERT (
    receiver_name_snapshot,
    receiver_account_snapshot,
    receiver_bank_snapshot
) ON public.service_requests TO gm_app;

GRANT SELECT (
    receiver_name_snapshot,
    receiver_account_snapshot,
    receiver_bank_snapshot
) ON public.service_requests TO gm_app;

COMMIT;

BEGIN;
GRANT SELECT (sample_qr_enabled),
INSERT (sample_qr_enabled),
UPDATE (sample_qr_enabled)
ON staging_payment_accounts TO gm_app;
COMMIT;


BEGIN;

GRANT SELECT (sample_account_number),
INSERT (sample_account_number),
UPDATE (sample_account_number)
ON public.staging_payment_accounts TO gm_app;

COMMIT;

-- Sample receipt storage permissions
BEGIN;
GRANT INSERT (
  sample_receipt_image,
  sample_receipt_mime
) ON public.deposit_requests TO gm_app;
COMMIT;

-- Catalog logo permissions
BEGIN;
GRANT SELECT ON catalog_logos TO gm_app;
GRANT INSERT (
 category,catalog_key,image_data,
 mime_type,enabled,updated_by
) ON catalog_logos TO gm_app;
GRANT UPDATE (
 image_data,mime_type,enabled,
 updated_by,updated_at
) ON catalog_logos TO gm_app;
COMMIT;


-- GM265 customer support team permissions
BEGIN;

GRANT SELECT ON
 public.customer_support_team,
 public.customer_private_support_group
TO gm_app;

GRANT INSERT (
 customer_id,officer_role,officer_name,
 whatsapp_number,active
), UPDATE (
 officer_name,whatsapp_number,active,updated_at
) ON public.customer_support_team TO gm_app;

GRANT INSERT (
 customer_id,invite_url,welcome_message,active
), UPDATE (
 invite_url,welcome_message,active,updated_at
) ON public.customer_private_support_group TO gm_app;

COMMIT;

-- GM265 customer notification inbox
BEGIN;
GRANT SELECT ON public.customer_announcements TO gm_app;
GRANT INSERT(customer_id,message), UPDATE(read_at) ON public.customer_announcements TO gm_app;
COMMIT;

-- GM265 migration 031: preview-only rewards permissions (fresh setup).
BEGIN;

GRANT SELECT ON
 public.reward_settings,
 public.reward_promos,
 public.reward_events
TO gm_app;

GRANT UPDATE (
 enabled,
 daily_spin_limit,
 spin_points,
 checkin_points
) ON public.reward_settings TO gm_app;

GRANT INSERT (
 code,points,enabled,expires_at,max_uses
) ON public.reward_promos TO gm_app;

GRANT INSERT (
 customer_id,kind,points,reward_day,promo_code
) ON public.reward_events TO gm_app;

GRANT UPDATE(enabled) ON public.reward_promos TO gm_app;
COMMIT;

-- GM265 migration 032: EPS configuration permissions
BEGIN;

GRANT SELECT ON public.eps_settings TO gm_app;

GRANT UPDATE (
 master_enabled,
 card_enabled,
 visa_enabled,
 mastercard_enabled,
 amex_enabled,
 updated_at,
 updated_by
) ON public.eps_settings TO gm_app;

-- GM265 migration 033: sandbox top-ups and one-time preview balance credits.
DO $$ BEGIN
 IF to_regclass('public.eps_sandbox_top_ups') IS NOT NULL THEN
  GRANT SELECT ON public.eps_sandbox_top_ups TO gm_app;
  GRANT INSERT (customer_id,request_key,merchant_reference,amount_aed_minor,amount_bdt_minor)
    ON public.eps_sandbox_top_ups TO gm_app;
  GRANT UPDATE (state,checkout_url,eps_payment_reference) ON public.eps_sandbox_top_ups TO gm_app;
 END IF;
END $$;

COMMIT;
