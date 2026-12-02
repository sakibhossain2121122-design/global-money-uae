import type { PoolClient } from 'pg';
import { ApiError, text, uuid } from './security.ts';

type User = {id:string; role:string};
type Context = {c:PoolClient; path:string; method:string|undefined; user:User; body:()=>Promise<Record<string,unknown>>; audit:(action:string,target?:string|null)=>Promise<void>};
const bool = (v:unknown) => {if(typeof v!=='boolean')throw new ApiError(400,'Boolean required');return v;};
const decimal = (v:unknown,max:number) => {const s=String(v??'');if(!/^\d{1,8}(\.\d{1,6})?$/.test(s)||Number(s)>max)throw new ApiError(400,'Invalid numeric configuration');return s;};
function fields(b:Record<string,unknown>,allowed:string[]) {if(Object.keys(b).some(k=>!allowed.includes(k)))throw new ApiError(400,'Unsupported fields');}
export async function premium15(ctx:Context):Promise<{data:unknown;status?:number}|null> {
 const {c,path,method,user,body,audit}=ctx;
 if(path.startsWith('/v1/admin/')&&user.role!=='admin')throw new ApiError(403,'Forbidden');
 const query=async(sql:string,values:unknown[]=[]) => (await c.query(sql,values)).rows;
 // Authenticated pilot quote: admin-configured reference only, no financial posting.
 if(method==='GET'&&path==='/v1/rates'&&process.env.GM204_PILOT_AUTH_ENABLED==='true'){
  if(process.env.DEVELOPMENT_EDITION_ENABLED==='true'||process.env.SYNTHETIC_REQUESTS_ENABLED==='true')
   throw new ApiError(503,'Pilot configuration unavailable');
  const identity=(await query('SELECT current_database() AS db,current_user AS role'))[0];
  if(identity?.db!=='gm204_staging'||identity?.role!=='gm_app')throw new ApiError(503,'Pilot database unavailable');
  const row=(await query("SELECT value,updated_at FROM rates WHERE pair='AED/BDT'"))[0];
  return {data:{pair:'AED/BDT',value:row?.value??null,updated_at:row?.updated_at??null,available:row?.value!=null,source:'admin_manual_staging',staging:true,postingEnabled:false,payoutEnabled:false}};
 }
 if(method==='GET'&&path==='/v1/overview') {
  const rates=await query("SELECT pair,value,updated_at FROM rates WHERE pair='AED/BDT'");
  const fees=await query('SELECT service,fixed_aed,percent,enabled FROM service_fees ORDER BY service');
  return {data:{release:'development-1.6.0',staging:true,balance:null,currency:'AED',postingEnabled:false,payoutEnabled:false,documentsAccepted:false,rate:rates[0]??null,rateSource:'admin_manual_staging',fees,syntheticRequestsEnabled:process.env.SYNTHETIC_REQUESTS_ENABLED==='true'}};
 }
 if(method==='GET'&&path==='/v1/staging-methods')return {data:await query('SELECT id,name,country,currency,staging_enabled,logo_url FROM payment_methods ORDER BY display_order,id')};
 if(method==='GET'&&path==='/v1/payout-banks')return {data:await query('SELECT id,name,code FROM payout_banks WHERE enabled=true ORDER BY name')};
 if(path==='/v1/admin/payment-methods') {
  if(method==='GET')return {data:await query('SELECT id,name,display_order,staging_enabled,logo_url FROM payment_methods ORDER BY display_order,id')};
  if(method==='PATCH') {
   const b=await body();fields(b,['id','name','display_order','staging_enabled','logo_url','logo_authorized']);const id=text(b.id,1,80);
   if(!Number.isInteger(b.display_order)||Number(b.display_order)<0||Number(b.display_order)>10000)throw new ApiError(400,'Invalid display order');
   if(b.logo_url!==undefined){if(b.logo_url!==null&&(!/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\//i.test(String(b.logo_url))||b.logo_authorized!==true))throw new ApiError(400,'Authorized HTTPS logo required');await c.query('UPDATE payment_methods SET logo_url=$1 WHERE id=$2',[b.logo_url,id]);}
   const rows=await query('UPDATE payment_methods SET name=$1,display_order=$2,staging_enabled=$3,updated_at=now() WHERE id=$4 RETURNING id',[text(b.name,1,100),b.display_order,bool(b.staging_enabled),id]);
   if(!rows.length)throw new ApiError(404,'Method not found');await audit('admin.staging_method.update',id);return {data:{ok:true,postingEnabled:false}};
  }
 }
 if(path==='/v1/admin/payment-accounts'||path==='/v1/admin/payout-banks') {
  const accounts=path.endsWith('payment-accounts');const table=accounts?'staging_payment_accounts':'payout_banks';
  if(method==='GET')return {data:await query('SELECT * FROM '+table+' ORDER BY updated_at DESC LIMIT 100')};
  if(method==='POST'||method==='PATCH') {
   const b=await body();fields(b,accounts?['id','payment_method_id','label','test_reference','enabled','sample_qr_enabled','sample_account_number']:['id','name','code','enabled']);
   const values:unknown[]=accounts?[text(b.payment_method_id,1,80),text(b.label,1,100),text(b.test_reference,1,65),bool(b.enabled),user.id]:[text(b.name,1,100),text(b.code,2,30),bool(b.enabled),user.id];
   if(accounts&&!/^TEST-[A-Z0-9-]{3,60}$/.test(String(values[2])))throw new ApiError(400,'TEST reference required; real account details are prohibited');
   if(!accounts&&!/^[A-Z0-9_]{2,30}$/.test(String(values[1])))throw new ApiError(400,'Invalid bank code');
   const cols=accounts?['payment_method_id','label','test_reference','enabled','updated_by']:['name','code','enabled','updated_by'];
   if(accounts&&process.env.NODE_ENV==='development')console.log('QR SAVE:',b.sample_qr_enabled);

   if(accounts&&b.sample_account_number!==undefined){
    const n=b.sample_account_number;
    if(n!==null&&n!==''&&
       (typeof n!=='string'||!/^(GM|TEST)-[0-9]{6,20}$/.test(n)))
      throw new ApiError(400,'Invalid sample account number');
    cols.push('sample_account_number');
    values.push(typeof n==='string'&&n!==''?n.replace(/^GM-/,'TEST-'):null);
   }
   if(accounts&&b.sample_qr_enabled!==undefined){cols.push('sample_qr_enabled');values.push(bool(b.sample_qr_enabled));}
   let rows;
   if(method==='POST')rows=await query(`INSERT INTO ${table}(${cols.join(',')}) VALUES(${values.map((_,i)=>'$'+(i+1)).join(',')}) RETURNING id`,values);
   else {values.push(uuid(b.id));rows=await query(`UPDATE ${table} SET ${cols.map((col,i)=>col+'=$'+(i+1)).join(',')},updated_at=now() WHERE id=$${values.length} RETURNING id`,values);}
   if(!rows.length)throw new ApiError(404,'Record not found');await audit('admin.'+table+'.'+(method==='POST'?'create':'update'),rows[0].id);return {data:{id:rows[0].id,staging:true},status:method==='POST'?201:200};
  }
 }

 if(method==='GET'&&path==='/v1/provider-rates'){
  return {data:await query('SELECT provider,rate,fee_aed,min_aed,max_aed,enabled,logo_url FROM provider_rates ORDER BY provider')};
 }

 if(path==='/v1/admin/provider-rates'){
  if(user.role!=='admin')throw new ApiError(403,'Forbidden');

  if(method==='GET'){
   return {data:await query('SELECT * FROM provider_rates ORDER BY provider')};
  }

  if(method==='PUT'){
   const b=await body();
   fields(b,['provider','rate','fee_aed','min_aed','max_aed','enabled','logo_url','logo_authorized']);

   const provider=text(b.provider,1,20);
   if(!['bKash','Nagad','Rocket','Upay','Bank'].includes(provider))
    throw new ApiError(400,'Invalid provider');

   const rate=decimal(b.rate,100000);
   const fee=decimal(b.fee_aed,100000);
   const min=decimal(b.min_aed,100000);
   const max=decimal(b.max_aed,100000);
   const enabled=bool(b.enabled);

   if(Number(rate)<=0||Number(min)<=0||Number(max)<Number(min)||Number(fee)<0)
    throw new ApiError(400,'Invalid provider configuration');

   if([fee,min,max].some(v=>!/^\d+(\.\d{1,2})?$/.test(v)))
    throw new ApiError(400,'Invalid AED precision');

   const logo=b.logo_url===null||b.logo_url===''?null:b.logo_url;
   if(logo!==null){
    if(typeof logo!=='string'||logo.length>2048||b.logo_authorized!==true)
     throw new ApiError(400,'Authorized logo required');
    let url:URL;
    try{url=new URL(logo)}catch{throw new ApiError(400,'Invalid logo URL')}
    if(url.protocol!=='https:'||url.username||url.password)
     throw new ApiError(400,'HTTPS logo required');
   }

   await c.query(
    'UPDATE provider_rates SET rate=$1,fee_aed=$2,min_aed=$3,max_aed=$4,enabled=$5,logo_url=$6,updated_by=$7,updated_at=now() WHERE provider=$8',
    [rate,fee,min,max,enabled,logo,user.id,provider]
   );

   await audit('admin.provider_rate.update',provider);
   return {data:{ok:true,staging:true}};
  }
 }
 if(path==='/v1/admin/pricing') {
  if(method==='GET')return {data:{rates:await query('SELECT pair,value,updated_at FROM rates'),fees:await query('SELECT service,fixed_aed,percent,enabled FROM service_fees ORDER BY service')}};
  if(method==='PUT') {
   const b=await body();fields(b,['rate','service','fixed_aed','percent','enabled']);
   if(!['add_money','send_money'].includes(String(b.service)))throw new ApiError(400,'Invalid service');
   const rate=decimal(b.rate,100000);if(Number(rate)<=0)throw new ApiError(400,'Positive rate required');
   await c.query("INSERT INTO rates(pair,value) VALUES('AED/BDT',$1) ON CONFLICT(pair) DO UPDATE SET value=$1,updated_at=now()",[rate]);
   await c.query(`INSERT INTO service_fees(service,fixed_aed,percent,enabled,updated_by) VALUES($1,$2,$3,$4,$5)
    ON CONFLICT(service) DO UPDATE SET fixed_aed=$2,percent=$3,enabled=$4,updated_by=$5,updated_at=now()`,[b.service,decimal(b.fixed_aed,100000),decimal(b.percent,100),bool(b.enabled),user.id]);
   await audit('admin.staging_pricing.update',String(b.service));return {data:{ok:true,source:'admin_manual_staging'}};
  }
 }
 if(method==='GET'&&path==='/v1/admin/audit')return {data:await query('SELECT id,actor_id,action,target,created_at FROM audit_logs ORDER BY id DESC LIMIT 100')};
 if(/^\/v1\/(admin\/)?support\/[0-9a-f-]{36}\/replies$/.test(path)) {
  const id=uuid(path.split('/').at(-2));const rows=await query('SELECT customer_id FROM support_tickets WHERE id=$1',[id]);
  if(!rows.length||(user.role!=='admin'&&rows[0].customer_id!==user.id))throw new ApiError(404,'Ticket not found');
  if(method==='GET')return {data:await query('SELECT r.id,r.message,r.created_at,c.role FROM support_replies r JOIN customers c ON c.id=r.actor_id WHERE r.ticket_id=$1 ORDER BY r.created_at,r.id',[id])};
  if(method==='POST') {const b=await body();fields(b,['message']);await c.query('INSERT INTO support_replies(ticket_id,actor_id,message) VALUES($1,$2,$3)',[id,user.id,text(b.message,1,4000)]);await audit('support.reply',id);return {data:{ok:true},status:201};}
 }
 return null;
}
