import type {PoolClient} from 'pg';
import {gm240Customer,sampleReviewCustomer} from './gm240-add-money.ts';
import {ApiError} from './security.ts';
import {testDepositReviewAllowed,testSendReviewAllowed} from './test-deposit-review.ts';
export type RecordScope='users'|'deposit-requests'|'send-money-requests';
export function recordScope(value:unknown):value is RecordScope{
 return value==='users'||value==='deposit-requests'||value==='send-money-requests';
}
export function normalizeRecordQuery(value:unknown):string|null{
 if(typeof value!=='string'||value.length>120)return null;
 return value.trim().replace(/\s+/g,' ');
}
/** Admin read-only lookup. Bind the search term; never mutate balances or requests. */
export async function readAdminRecords(c:PoolClient,scope:RecordScope,q:string,gm240:boolean,configuredCustomer:string|undefined){
 const cached=new Map<unknown,Promise<string|undefined>>();
 const sample=(id:unknown)=>{
  if(!cached.has(id))cached.set(id,sampleReviewCustomer(c,gm240,configuredCustomer,id));
  return cached.get(id)!;
 };
 if(scope==='users'){
 const rows=(await c.query(
  `SELECT id,email,name,uae_mobile,customer_care_name,status,role FROM customers
    WHERE ($1='' OR (role='customer' AND strpos(lower(concat_ws(' ',name,uae_mobile,id::text)),lower($1))>0))
    ORDER BY created_at DESC LIMIT 100`,[q])).rows;
 // For searched customer records, expose only verified sample wallets when explicitly enabled.
 if(gm240&&q&&process.env.GM265_ALL_SAMPLE_REVIEWS_ENABLED==='true'){
  const eligible=await Promise.all(rows.map(async row=>({row,eligible:await sample(row.id)})));
  const ids=eligible.filter(x=>x.eligible===x.row.id&&typeof x.eligible==='string').map(x=>x.eligible);
  if(!ids.length)return rows;
  const balances=(await c.query(
   `SELECT u.id,coalesce(sum(e.delta_minor),0)::text AS minor
     FROM customers u LEFT JOIN dev_balance_events e ON e.customer_id=u.id
     WHERE u.id=ANY($1::uuid[]) AND EXISTS(SELECT 1 FROM development_control WHERE id=true AND balance_enabled=true)
     GROUP BY u.id`,[ids])).rows;
  const byId=new Map(balances.map(b=>[b.id,b.minor]));
  return rows.map(row=>typeof byId.get(row.id)==='string'?{...row,simulated_balance_minor:byId.get(row.id)}:row);
 }
 // Only expose the non-spendable balance of the explicitly designated sample customer.
 if(gm240&&configuredCustomer&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(configuredCustomer)&&rows.some(row=>row.id===configuredCustomer)){
  try{await gm240Customer(c,configuredCustomer);}catch(error){if(error instanceof ApiError&&error.status===403)return rows;throw error;}
  const balance=(await c.query(`SELECT (SELECT coalesce(sum(delta_minor),0)::text FROM dev_balance_events WHERE customer_id=$1) AS minor FROM development_control WHERE id=true AND balance_enabled=true`,[configuredCustomer])).rows[0];
  if(typeof balance?.minor==='string')return rows.map(row=>row.id===configuredCustomer?{...row,simulated_balance_minor:balance.minor}:row);
 }
 return rows;
 }
 if(scope==='deposit-requests')return Promise.all((await c.query(
  `SELECT d.id,d.customer_id,c.name AS customer_name,
    CASE WHEN c.uae_mobile IS NULL THEN NULL ELSE '••••'||right(c.uae_mobile,4) END AS customer_mobile,
    d.payment_method_id,d.receipt_fixture_key,d.amount_aed,d.status,d.fixture_only,
    d.created_at,d.updated_at,d.transaction_reference,d.reference_updated_at
    FROM deposit_requests d LEFT JOIN customers c ON c.id=d.customer_id
    WHERE d.fixture_only=true
    AND ($1='' OR strpos(lower(concat_ws(' ',c.name,c.uae_mobile,d.customer_id::text,d.id::text,d.transaction_reference)),lower($1))>0)
    ORDER BY d.created_at DESC LIMIT 100`,[q])).rows.map(async row=>({...row,test_review_allowed:testDepositReviewAllowed(gm240,await sample(row.customer_id),row)})));
 return Promise.all((await c.query(
  `SELECT s.id,s.customer_id,c.name AS customer_name,
    CASE WHEN c.uae_mobile IS NULL THEN NULL ELSE '••••'||right(c.uae_mobile,4) END AS customer_mobile,
    s.beneficiary_id,s.amount_aed,s.status,s.created_at,s.updated_at,s.transaction_reference,s.reference_updated_at,
    s.provider_snapshot,s.rate_snapshot,s.fee_aed_snapshot,s.receiver_bdt,s.receiver_name_snapshot,s.receiver_account_snapshot,s.receiver_bank_snapshot,s.customer_note,s.idempotency_key
    FROM service_requests s LEFT JOIN customers c ON c.id=s.customer_id
    WHERE s.request_type='send_money' AND s.customer_note='Synthetic request only' AND s.idempotency_key LIKE 'synthetic:%'
    AND ($1='' OR strpos(lower(concat_ws(' ',c.name,c.uae_mobile,s.customer_id::text,s.id::text,s.transaction_reference)),lower($1))>0)
    ORDER BY s.created_at DESC LIMIT 100`,[q])).rows.map(async ({customer_note,idempotency_key,...row})=>({...row,fixture_only:true,test_review_allowed:testSendReviewAllowed(gm240,await sample(row.customer_id),{customer_id:row.customer_id,customer_note,idempotency_key})})));
}
