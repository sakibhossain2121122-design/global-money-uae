import type {PoolClient} from 'pg';
import {sampleReviewCustomer} from './gm240-add-money.ts';

export async function transactionInbox(
 c:PoolClient,
 kind:'deposit'|'send',
 id:string,
 customerId:string,
 stagingGate:boolean
){
 if(!stagingGate || process.env.GM265_TRANSACTION_INBOX_ENABLED!=='true' ||
 process.env.GM264_CUSTOMER_INBOX_ENABLED!=='true')
  return;

 if(!customerId ||
 await sampleReviewCustomer(c,stagingGate,process.env.GM264_ADD_MONEY_TEST_CUSTOMER_ID,customerId)!==customerId)
  return;

 const sql=kind==='deposit'
 ? `SELECT amount_aed,transaction_reference,
    to_char(reviewed_at AT TIME ZONE 'Asia/Dubai','DD Mon YYYY HH12:MI:SS AM') AS stamp
    FROM deposit_requests
    WHERE id=$1 AND customer_id=$2
    AND fixture_only=true AND status='successful'`
 : `SELECT amount_aed,transaction_reference,
    provider_snapshot,rate_snapshot,fee_aed_snapshot,
    receiver_bdt,
    to_char(reviewed_at AT TIME ZONE 'Asia/Dubai','DD Mon YYYY HH12:MI:SS AM') AS stamp
    FROM service_requests
    WHERE id=$1 AND customer_id=$2
    AND request_type='send_money'
    AND customer_note='Synthetic request only'
    AND idempotency_key LIKE 'synthetic:%'
    AND status='successful'`;

 const row=(await c.query(sql,[id,customerId])).rows[0];

 if(!row || !row.stamp ||
 !/^TEST-[A-Z0-9-]{3,60}$/.test(
 String(row.transaction_reference??'')))
  return;

 const date=row.stamp;

 const message=[
  kind==='deposit'
   ? 'Add Money Successful (Staging)'
   : 'Send Money Successful (Staging)',
  'Amount: '+row.amount_aed+' AED',
  'TRX ID: '+row.transaction_reference,
  'Date & Time: '+date+' UAE',
  ...(kind==='send'?[
   'Receiver gets: '+row.receiver_bdt+' BDT',
   'Rate: '+row.rate_snapshot+' BDT/AED',
   'Fee: '+row.fee_aed_snapshot+' AED',
   'Provider: '+row.provider_snapshot
  ]:[]),
  'Simulation only. No real money transferred.'
 ].join('\n');

 await c.query(
  `INSERT INTO customer_announcements
   (customer_id,message)
   VALUES($1,$2)`,
  [customerId,message.slice(0,500)]
 );
}
