import type { PoolClient } from 'pg';
import { fileTypeFromBuffer } from 'file-type';
import { ApiError } from './security.ts';

type Context = {
 c: PoolClient;
 path: string;
 method: string | undefined;
 user: { id: string; role: string };
 body: () => Promise<Record<string, unknown>>;
 audit: (action: string, target: string) => Promise<void>;
};

export async function logoManagement(
 ctx: Context
): Promise<{data: unknown; status?: number} | undefined> {
 const {c,path,method,user,body,audit}=ctx;

 if(path!=='/v1/admin/logos' &&
    path!=='/v1/catalog-logos') return undefined;

 const stagingLogo =
    path==='/v1/admin/logos' &&
    process.env.RENDER_SERVICE_NAME==='global-money-uae-staging-204' &&
    process.env.GM204_ADMIN_REGISTRATION_ENABLED==='true' &&
    process.env.GM204_PILOT_AUTH_ENABLED==='true' &&
    process.env.DEVELOPMENT_EDITION_ENABLED==='false' &&
    process.env.SYNTHETIC_REQUESTS_ENABLED==='false';

 if(stagingLogo){
   if(user.role!=='admin')
     throw new ApiError(403,'Forbidden');
   const r=await c.query(
     'SELECT current_database() AS db,current_user AS role');
   if(r.rows[0]?.db!=='gm204_staging' ||
      r.rows[0]?.role!=='gm_app')
     throw new ApiError(503,'Staging database unavailable');
 }else if(process.env.NODE_ENV!=='development' ||
    process.env.DEVELOPMENT_EDITION_ENABLED!=='true')
  throw new ApiError(404,'Logo management unavailable');

 const admin=path==='/v1/admin/logos';

 if(admin && user.role!=='admin')
  throw new ApiError(403,'Forbidden');

 if(method==='GET'){
  const rows=await c.query(
   `SELECT category,catalog_key,mime_type,
    enabled,updated_at,
    encode(image_data,'base64') AS image
    FROM catalog_logos
    WHERE ($1::boolean OR enabled=true)
    ORDER BY category,catalog_key`,
   [admin]
  );
  return {data:rows.rows};
 }

 if(!admin)
  throw new ApiError(403,'Forbidden');

 const b=await body();
 const category=String(b.category??'');
 const key=String(b.catalog_key??'');

 if(!['uae','bd'].includes(category) ||
    !/^[A-Za-z0-9 _&.-]{1,80}$/.test(key))
  throw new ApiError(400,'Invalid logo category or key');

 if(method==='POST'){
  if(b.authorized!==true)
   throw new ApiError(400,'Logo authorization required');

  if(typeof b.image!=='string' ||
     b.image.length>1398104 ||
     !/^[A-Za-z0-9+/]+={0,2}$/.test(b.image))
   throw new ApiError(400,'Invalid image');

  const image=Buffer.from(b.image,'base64');

  if(!image.length || image.length>1048576)
   throw new ApiError(413,'Maximum logo size 1 MB');

  const type=await fileTypeFromBuffer(image);

  if(!type || !['image/png','image/jpeg',
    'image/webp'].includes(type.mime))
   throw new ApiError(400,'PNG, JPG or WebP required');

  await c.query(
   `INSERT INTO catalog_logos
    (category,catalog_key,image_data,
     mime_type,enabled,updated_by)
    VALUES($1,$2,$3,$4,true,$5)
    ON CONFLICT(category,catalog_key)
    DO UPDATE SET image_data=$3,mime_type=$4,
    enabled=true,updated_by=$5,updated_at=now()`,
   [category,key,image,type.mime,user.id]
  );

  await audit('admin.logo.upload',category+':'+key);
  return {data:{ok:true,staging:true}};
 }

 if(method==='PATCH'){
  if(typeof b.enabled!=='boolean')
   throw new ApiError(400,'Enabled must be boolean');

  const result=await c.query(
   `UPDATE catalog_logos SET enabled=$1,
    updated_by=$2,updated_at=now()
    WHERE category=$3 AND catalog_key=$4`,
   [b.enabled,user.id,category,key]
  );

  if(!result.rowCount)
   throw new ApiError(404,'Logo not found');

  await audit('admin.logo.toggle',category+':'+key);
  return {data:{ok:true,staging:true}};
 }

 throw new ApiError(405,'Method not allowed');
}
