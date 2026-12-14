import sharp from 'sharp';
import {createHash} from 'node:crypto';
import {ApiError} from './security.ts';

export async function processGalleryImage(
 value:unknown,
 mime:unknown
){
 if(typeof value!=='string' ||
    value.length>6990508 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(value))
  throw new ApiError(400,'Invalid image encoding');

 const bytes=Buffer.from(value,'base64');

 if(bytes.length<8 ||
    bytes.length>5242880 ||
    bytes.toString('base64')!==value)
  throw new ApiError(400,'Invalid image size');

 const formats:Record<string,string>={
  'image/jpeg':'jpeg',
  'image/png':'png',
  'image/webp':'webp'
 };

 if(typeof mime!=='string' ||
    !Object.hasOwn(formats,mime))
  throw new ApiError(400,'Unsupported image format');

 try{
  const image=sharp(bytes,{
   limitInputPixels:16000000,
   failOn:'warning'
  });

  const info=await image.metadata();

  if(info.format!==formats[mime] ||
     (info.pages??1)>1)
   throw new Error('Invalid image format');

  const cleaned=await image
   .rotate()
   .resize({
    width:2048,
    height:2048,
    fit:'inside',
    withoutEnlargement:true
   })
   .flatten({background:'#ffffff'})
   .jpeg({quality:85})
   .toBuffer();

  if(cleaned.length>5242880)
   throw new Error('Image too large');

  return {
   bytes:cleaned,
   mime:'image/jpeg',
   sha256:createHash('sha256')
    .update(cleaned).digest('hex')
  };

 }catch{
  throw new ApiError(400,'Invalid or unsafe image');
 }
}
