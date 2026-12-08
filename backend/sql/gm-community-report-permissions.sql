BEGIN;

GRANT SELECT ON community_daily_activity TO gm_app;

GRANT INSERT(activity_date,customer_id)
ON community_daily_activity TO gm_app;

GRANT SELECT ON community_daily_reports TO gm_app;

GRANT INSERT(
 report_date,member_capacity,total_members,
 active_members,inactive_members,new_members
)
ON community_daily_reports TO gm_app;

GRANT UPDATE(published_at)
ON community_daily_reports TO gm_app;

GRANT UPDATE(publish_to_community)
ON community_report_settings TO gm_app;

COMMIT;
