import {stagingRegistrationAllowed} from '../registration204.ts';
import {publishDailyReport} from './report-publisher.ts';
import type {Pool} from 'pg';
import {generateDailyReport} from './daily-report.ts';

export function startCommunityReportScheduler(pool:Pool){

 let running=false;

 async function tick(){

  if(running)return;
  running=true;

  try{
   const c=await pool.connect();

   try{
    await c.query('BEGIN');

    const db=(await c.query(`
     SELECT current_database() AS db,
            current_user AS role
    `)).rows[0];

    if(db.db!=='gm204_staging' ||
       db.role!=='gm_app'){
     await c.query('ROLLBACK');
     return;
    }

    const cfg=(await c.query(`
     SELECT daily_report_enabled,
            report_hour,
            extract(hour FROM
             now() AT TIME ZONE 'Asia/Dubai'
            )::int AS current_hour
     FROM community_report_settings
     WHERE id=true
    `)).rows[0];

    if(cfg?.daily_report_enabled &&
       cfg.current_hour===cfg.report_hour){

     const report=await generateDailyReport(c);

     if(report){
      await publishDailyReport(c);
     }
    }

    await c.query('COMMIT');

   }catch(e){
    await c.query('ROLLBACK');
    throw e;
   }finally{
    c.release();
   }

  }catch{
   console.error('Community report scheduler failed');
  }finally{
   running=false;
  }
 }

 if(!stagingRegistrationAllowed())return;

 if(process.env.GM260_COMMUNITY_ENABLED!=='true')
  return;

 if(process.env.GM264_DAILY_REPORTS_ENABLED!=='true')
  return;

 if(process.env.DEVELOPMENT_EDITION_ENABLED!=='false')
  return;

 if(process.env.SYNTHETIC_REQUESTS_ENABLED!=='false')
  return;

 const timer=setInterval(()=>void tick(),60000);
 timer.unref();

 void tick();

 console.log('Community report scheduler started');
}
