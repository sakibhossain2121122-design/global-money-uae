BEGIN;

GRANT SELECT ON
 public.uae_community_settings,
 public.uae_community_members,
 public.uae_community_messages
TO gm_app;

GRANT UPDATE (
 enabled,
 customer_posting,
 moderation_required,
 name_en,
 name_bn,
 welcome_en,
 welcome_bn,
 member_capacity,
 auto_join,
 show_activity,
 updated_at
) ON public.uae_community_settings TO gm_app;

GRANT INSERT (
 customer_id,
 blocked,
 muted,
 last_seen_at
) ON public.uae_community_members TO gm_app;

GRANT UPDATE (
 blocked,
 muted,
 last_seen_at
) ON public.uae_community_members TO gm_app;

GRANT INSERT (
 sender_id,
 sender_type,
 language,
 message,
 status,
 announcement
) ON public.uae_community_messages TO gm_app;

GRANT UPDATE (status)
ON public.uae_community_messages TO gm_app;

GRANT SELECT ON
 public.community_report_settings
TO gm_app;

GRANT UPDATE (
 daily_report_enabled,
 rate_alert_enabled,
 activity_report_enabled,
 report_hour,
 updated_at
) ON public.community_report_settings TO gm_app;

COMMIT;
