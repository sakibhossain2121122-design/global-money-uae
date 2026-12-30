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
