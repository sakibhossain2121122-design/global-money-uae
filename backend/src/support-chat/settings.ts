import type {PoolClient} from 'pg';
import {ApiError} from '../security.ts';

export async function getSupportSettings(c:PoolClient){
 const r=await c.query(
  'SELECT * FROM support_chat_settings WHERE id=true'
 );
 if(!r.rows[0])
  throw new ApiError(503,'Support settings unavailable');
 return r.rows[0];
}

export async function updateSupportSettings(
 c:PoolClient,
 body:Record<string,unknown>
){
 const flags=[
  'chatbot_enabled',
  'live_chat_enabled',
  'whatsapp_enabled',
  'group_enabled',
  'hotline_enabled'
 ];

 const fields=[
  ...flags,
  'whatsapp_number',
  'hotline_number',
  'group_url',
  'welcome_message'
 ];

 if(Object.keys(body).length===0 ||
    Object.keys(body).some(k=>!fields.includes(k)))
  throw new ApiError(400,'Invalid settings');

 const current=await getSupportSettings(c);
 const next={...current,...body};

 for(const key of flags){
  if(typeof next[key]!=='boolean')
   throw new ApiError(400,'Boolean required');
 }

 for(const key of [
  'whatsapp_number','hotline_number'
 ]){
  if(next[key]!==null &&
   (typeof next[key]!=='string' ||
   !/^\+[1-9][0-9]{6,14}$/.test(next[key])))
   throw new ApiError(400,'Invalid phone number');
 }

 if(next.whatsapp_enabled && !next.whatsapp_number)
  throw new ApiError(400,'WhatsApp number required');

 if(next.hotline_enabled && !next.hotline_number)
  throw new ApiError(400,'Hotline number required');

 if(next.group_url!==null){
  if(typeof next.group_url!=='string' ||
     !/^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]{10,100}$/.test(next.group_url))
   throw new ApiError(400,'Invalid WhatsApp group link');
 }

 if(next.group_enabled && !next.group_url)
  throw new ApiError(400,'Group link required');

 if(typeof next.welcome_message!=='string' ||
    next.welcome_message.trim().length<1 ||
    next.welcome_message.length>500)
  throw new ApiError(400,'Invalid welcome message');

 await c.query(`
 UPDATE support_chat_settings SET
 chatbot_enabled=$1,
 live_chat_enabled=$2,
 whatsapp_enabled=$3,
 group_enabled=$4,
 hotline_enabled=$5,
 whatsapp_number=$6,
 hotline_number=$7,
 group_url=$8,
 welcome_message=$9,
 updated_at=now()
 WHERE id=true`,
 fields.map(key=>next[key])
 );

 return getSupportSettings(c);
}
