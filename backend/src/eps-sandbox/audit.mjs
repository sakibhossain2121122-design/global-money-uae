// Read-only reconciliation of normalized, independently obtained reports.
// No API, credentials, wallet posting, authorization or settlement action.
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
const id=x=>typeof x==='string' && /^[A-Za-z0-9_-]{1,100}$/.test(x)
const positive=x=>Number.isSafeInteger(x)&&x>0
function once(rows,field,value){
 return id(value)&&rows.filter(r=>r[field]===value).length===1
}
export function reconcile(rows){
 if(!Array.isArray(rows)||rows.some(r=>!r||typeof r!=='object'))throw Error('Invalid report')
 return rows.map(r=>{
  const result=status=>({order:id(r.order)?r.order:null,status})
  if(!once(rows,'order',r.order)||!once(rows,'transaction',r.transaction))return result('CHECK_DUPLICATE_OR_MISSING_ID')
  if(!id(r.store)||r.store!==r.reportStore||r.order!==r.reportOrder||r.currency!=='BDT'||r.walletCurrency!=='AED')return result('CHECK_STORE_ORDER_CURRENCY')
  if(!positive(r.fils)||!positive(r.rateMicros)||!positive(r.paisa)||!id(r.quote)||!positive(r.issued)||!positive(r.paid)||!positive(r.expires)||r.issued>r.paid||r.paid>=r.expires)return result('CHECK_QUOTE')
  // 1 AED = rateMicros / 1,000,000 BDT. Half-up rounding to one paisa.
  const gross=(BigInt(r.fils)*BigInt(r.rateMicros)+500000n)/1000000n
  if(gross!==BigInt(r.paisa))return result('CHECK_GROSS')
  if(r.payment!=='Success')return result('PAYMENT_UNCONFIRMED')
  if(!r.bankReference)return result('AWAIT_BANK_REPORT')
  if(!once(rows,'bankReference',r.bankReference)||r.bankCurrency!=='BDT'||r.bankTransaction!==r.transaction||
    !Number.isSafeInteger(r.feePaisa)||r.feePaisa<0||!positive(r.netPaisa)||r.netPaisa!==r.paisa-r.feePaisa)
    return result('CHECK_BANK_REPORT')
  return result('REPORTS_MATCH_ONLY')
 })
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
 console.log(JSON.stringify(reconcile(JSON.parse(readFileSync(process.argv[2],'utf8'))),null,2))
