CREATE TABLE tutorial_videos (
 key text PRIMARY KEY CHECK(key IN ('add_money','send_money','account_opening')),
 video_url text CHECK(video_url IS NULL OR (length(video_url)<=512 AND video_url LIKE 'https://%')),
 enabled boolean NOT NULL DEFAULT false,
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(NOT enabled OR video_url IS NOT NULL)
);

INSERT INTO tutorial_videos(key) VALUES
 ('add_money'),('send_money'),('account_opening');
