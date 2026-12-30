export function publicPreviewText(value:unknown):string|null{
 if(typeof value!=='string')return null;
 const text=value.trim();
 // Lock-screen text must be short, plain and free of obvious identifiers.
 // The administrator must also explicitly confirm that it contains no private data.
 if(!text || text.length>140 || /[\p{N}@]|https?:|www\.|[\p{Cc}\p{Cf}]/iu.test(text))return null;
 return text;
}
