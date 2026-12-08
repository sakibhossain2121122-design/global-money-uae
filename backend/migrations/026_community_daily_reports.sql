CREATE TABLE community_daily_activity (
 activity_date date NOT NULL,
 customer_id uuid NOT NULL REFERENCES customers(id),
 first_seen_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(activity_date, customer_id)
);

CREATE TABLE community_daily_reports (
 report_date date PRIMARY KEY,
 member_capacity integer NOT NULL,
 total_members integer NOT NULL,
 active_members integer NOT NULL,
 inactive_members integer NOT NULL,
 new_members integer NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 published_at timestamptz,
 CHECK(active_members >= 0),
 CHECK(inactive_members >= 0),
 CHECK(total_members = active_members + inactive_members)
);

ALTER TABLE community_report_settings
ADD COLUMN publish_to_community boolean
NOT NULL DEFAULT false;
