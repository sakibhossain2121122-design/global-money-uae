import type {PoolClient} from 'pg';

export async function publishDailyReport(c:PoolClient){

 const community=(await c.query(`
  SELECT enabled
  FROM uae_community_settings
  WHERE id=true
  FOR UPDATE
 `)).rows[0];

 if(!community?.enabled)return false;

 const adminId=process.env.GM264_REPORT_ADMIN_ID;

 if(!adminId)return false;

 if(!/^[0-9a-f-]{36}$/i.test(adminId))
  return false;

 const settings=(await c.query(`
  SELECT daily_report_enabled,publish_to_community
  FROM community_report_settings
  WHERE id=true
  FOR UPDATE
 `)).rows[0];

 if(!settings?.daily_report_enabled ||
    !settings?.publish_to_community)
  return false;

 const admin=(await c.query(`
  SELECT id FROM customers
  WHERE id=$1 AND role='admin'
  AND status='active'
 `,[adminId])).rows[0];

 if(!admin)return false;

 const report=(await c.query(`
  SELECT *,
   to_char(report_date,'YYYY-MM-DD') AS date_label
  FROM community_daily_reports
  WHERE report_date=
   (now() AT TIME ZONE 'Asia/Dubai')::date
  AND published_at IS NULL
  FOR UPDATE
 `)).rows[0];

 if(!report)return false;

 const message=[
  'GLOBAL MONEY UAE',
  'Official Daily Community Report',
  'Date: '+report.date_label,
  '',
  'Community Capacity: '+report.member_capacity,
  'Total Members: '+report.total_members,
  'Active Customers: '+report.active_members,
  'Inactive Customers: '+report.inactive_members,
  'New Members: '+report.new_members,
  '',
  'Activity snapshot (UAE time): '+new Date(
   report.created_at
  ).toLocaleString('en-GB',{
   timeZone:'Asia/Dubai'
  }),
  'Preview Community Service'
 ].join('\n');

 await c.query(`
  INSERT INTO uae_community_messages
  (sender_id,sender_type,language,message,
   status,announcement)
  VALUES($1,'admin','en',$2,'published',true)
 `,[admin.id,message]);

 await c.query(`
  UPDATE community_daily_reports
  SET published_at=now()
  WHERE report_date=
   (now() AT TIME ZONE 'Asia/Dubai')::date
 `);

 await c.query(`
  INSERT INTO audit_logs(actor_id,action,target)
  VALUES($1,$2,$3)
 `,[
  admin.id,
  'community.daily_report.publish',
  report.date_label
 ]);

 return true;
}
