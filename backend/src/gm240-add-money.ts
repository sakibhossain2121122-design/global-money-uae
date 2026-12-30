import type {PoolClient} from 'pg';
import {ApiError} from './security.ts';
import {stagingRegistrationAllowed} from './registration204.ts';
export async function gm240Gate(c:PoolClient):Promise<boolean>{
 if(process.env.GM204_STAGING_ADD_MONEY_ENABLED!=='true')return false;
 if(!stagingRegistrationAllowed() || process.env.RENDER_SERVICE_NAME!=='global-money-uae-staging-204')throw new ApiError(503,'Staging Add Money unavailable');
 const x=(await c.query('SELECT current_database() AS db,current_user AS role')).rows[0];
 if(x?.db!=='gm204_staging'||x?.role!=='gm_app')throw new ApiError(503,'Staging Add Money unavailable');
 const control=(await c.query('SELECT maintenance FROM development_control WHERE id=true')).rows[0];
 if(control?.maintenance!==false)throw new ApiError(503,'Staging maintenance');
 return true;
}
export async function gm240Customer(c:PoolClient,id:string){
 const x=(await c.query(`SELECT EXISTS(
 SELECT 1 FROM customers u
 WHERE u.id=$1
 AND u.role='customer'
 AND u.status='active'
 AND (
   (
     u.email=(substring(u.uae_mobile from 2)||'@gm204-pending.invalid')
     AND EXISTS (
       SELECT 1 FROM gm204_registration_applications a
       WHERE a.mobile=u.uae_mobile
       AND a.status='approved'
     )
   )
   OR (
     $2::boolean
     AND u.email=(substring(u.uae_mobile from 2)||'@gm260-preview.invalid')
   )
 )
) AS allowed`,[id,process.env.GM260_AUTO_PREVIEW_REGISTRATION==='true'])).rows[0];
 if(x?.allowed!==true)throw new ApiError(403,'Approved sample customer required');
}

/** Opt-in expansion only after the staging gate and approved sample account check. */
export async function sampleReviewCustomer(c:PoolClient,gate:boolean,configured:string|undefined,id:unknown):Promise<string|undefined>{
 if(!gate)return undefined;
 if(process.env.GM265_ALL_SAMPLE_REVIEWS_ENABLED!=='true')return configured;
 if(typeof id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id))return undefined;
 try{await gm240Customer(c,id);return id;}
 catch(error){if(error instanceof ApiError&&error.status===403)return undefined;throw error;}
}
