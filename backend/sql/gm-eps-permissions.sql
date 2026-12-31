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

COMMIT;
