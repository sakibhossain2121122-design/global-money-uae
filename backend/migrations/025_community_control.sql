ALTER TABLE uae_community_settings
ADD COLUMN member_capacity integer NOT NULL
DEFAULT 10000
CHECK (member_capacity BETWEEN 1 AND 100000),
ADD COLUMN auto_join boolean NOT NULL DEFAULT true,
ADD COLUMN show_activity boolean NOT NULL DEFAULT true;

ALTER TABLE uae_community_members
ADD COLUMN last_seen_at timestamptz;

CREATE INDEX uae_community_last_seen_idx
ON uae_community_members(last_seen_at);

CREATE TABLE community_report_settings (
 id boolean PRIMARY KEY DEFAULT true CHECK(id),
 daily_report_enabled boolean NOT NULL DEFAULT false,
 rate_alert_enabled boolean NOT NULL DEFAULT false,
 activity_report_enabled boolean NOT NULL DEFAULT false,
 report_hour integer NOT NULL DEFAULT 22
 CHECK(report_hour BETWEEN 0 AND 23),
 updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO community_report_settings(id)
VALUES(true);
