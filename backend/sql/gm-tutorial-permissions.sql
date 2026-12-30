-- GM265 tutorial settings. Apply as the migration owner, after migration 032.
BEGIN;
GRANT SELECT ON public.tutorial_videos TO gm_app;
GRANT UPDATE(video_url,enabled,updated_at) ON public.tutorial_videos TO gm_app;
COMMIT;
