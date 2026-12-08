import test from 'node:test';
import assert from 'node:assert/strict';
import type {Pool} from 'pg';
import {startCommunityReportScheduler}
from '../src/community/report-scheduler.ts';

test('Disabled scheduler never connects',()=>{
 process.env.GM264_DAILY_REPORTS_ENABLED='false';

 let connections=0;

 const pool={
  async connect(){
   connections++;
   throw new Error('Unexpected connection');
  }
 } as unknown as Pool;

 startCommunityReportScheduler(pool);
 assert.equal(connections,0);
});

test('Enabled scheduler rejects wrong database',async()=>{
 Object.assign(process.env,{
  GM204_ADMIN_REGISTRATION_ENABLED:'true',
  GM204_PILOT_AUTH_ENABLED:'true',
  DEVELOPMENT_EDITION_ENABLED:'false',
  SYNTHETIC_REQUESTS_ENABLED:'false',
  GM260_COMMUNITY_ENABLED:'true',
  GM264_DAILY_REPORTS_ENABLED:'true'
 });

 const queries:string[]=[];
 let released=false;

 const pool={
  async connect(){
   return {
    async query(sql:string){
     queries.push(sql.trim());
     if(sql.includes('current_database()')){
      return {rows:[{
       db:'wrong_database',
       role:'gm_app'
      }]};
     }
     return {rows:[]};
    },
    release(){released=true;}
   };
  }
 } as unknown as Pool;

 startCommunityReportScheduler(pool);

 await new Promise(resolve=>setImmediate(resolve));

 assert.equal(queries[0],'BEGIN');
 assert.equal(queries.at(-1),'ROLLBACK');
 assert.equal(released,true);
 assert.equal(queries.length,3);
});
