-- 021: admin-controlled unverified staging applications; no money permissions.
CREATE TABLE gm204_registration_control (
 id boolean PRIMARY KEY DEFAULT true CHECK(id),
 enabled boolean NOT NULL DEFAULT false
);
INSERT INTO gm204_registration_control(id) VALUES(true);
CREATE TABLE gm204_registration_applications (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 mobile text NOT NULL CHECK(mobile ~ '^\+9715[024568][0-9]{7}$'),
 name text NOT NULL,
 password_hash text,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
 created_at timestamptz NOT NULL DEFAULT now(),
 reviewed_at timestamptz,
 CHECK((status='pending')=(password_hash IS NOT NULL))
);
CREATE UNIQUE INDEX gm204_one_pending_mobile ON gm204_registration_applications(mobile) WHERE status='pending';
-- Runtime must not own this table. Keep grants narrow.
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='gm_app') THEN
  GRANT SELECT ON gm204_registration_control TO gm_app;
  GRANT UPDATE(enabled) ON gm204_registration_control TO gm_app;
  GRANT SELECT ON gm204_registration_applications TO gm_app;
  GRANT INSERT(mobile,name,password_hash) ON gm204_registration_applications TO gm_app;
  GRANT UPDATE(status,password_hash,reviewed_at) ON gm204_registration_applications TO gm_app;
 END IF;
END $$;
