import type {PoolClient} from 'pg';

export async function generateDailyReport(c:PoolClient){

 const cfg=(await c.query(`
  SELECT member_capacity,enabled
  FROM uae_community_settings
  WHERE id=true
  FOR UPDATE
 `)).rows[0];

 if(!cfg?.enabled)return null;

 const result=await c.query(`
  WITH today AS (
   SELECT
   (now() AT TIME ZONE 'Asia/Dubai')::date AS day
  ),
  eligible AS (
   SELECT m.customer_id,m.joined_at
   FROM uae_community_members m
   JOIN customers u ON u.id=m.customer_id
   WHERE m.blocked=false
   AND u.status='active'
   AND u.role='customer'
   AND u.uae_mobile ~ '^[+]9715[024568][0-9]{7}$'
  ),
  counts AS (
   SELECT
    count(*)::int AS total,
    count(a.customer_id)::int AS active,
    count(*) FILTER (
     WHERE
     (e.joined_at AT TIME ZONE 'Asia/Dubai')::date
     = t.day
    )::int AS new_members
   FROM eligible e
   CROSS JOIN today t
   LEFT JOIN community_daily_activity a
    ON a.customer_id=e.customer_id
    AND a.activity_date=t.day
  )
  INSERT INTO community_daily_reports(
   report_date,member_capacity,total_members,
   active_members,inactive_members,new_members
  )
  SELECT t.day,$1,c.total,c.active,
         c.total-c.active,c.new_members
  FROM counts c CROSS JOIN today t
  ON CONFLICT(report_date) DO NOTHING
  RETURNING *
 `,[cfg.member_capacity]);

 if(result.rows[0])return result.rows[0];

 return (await c.query(`
  SELECT * FROM community_daily_reports
  WHERE report_date=
   (now() AT TIME ZONE 'Asia/Dubai')::date
 `)).rows[0]??null;
}
