BEGIN;
GRANT SELECT ON customer_announcements TO gm_app;
GRANT INSERT(customer_id,message)
 ON customer_announcements TO gm_app;
GRANT UPDATE(read_at)
 ON customer_announcements TO gm_app;
COMMIT;
