BEGIN;
GRANT SELECT ON notification_templates, notification_preview_history TO gm_app;
GRANT INSERT(channel,language,name,message) ON notification_templates TO gm_app;
GRANT INSERT(actor_id,template_id,channel) ON notification_preview_history TO gm_app;
-- Consent remains inaccessible to runtime until a verified customer consent flow exists.
COMMIT;
