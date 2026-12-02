import { defineConfig } from 'vite';
export default defineConfig({
  server:{proxy:{'/v1':'http://127.0.0.1:3000','/gm204/v1':{target:'http://127.0.0.1:3000',rewrite:path=>path.replace(/^\/gm204/,'')}}},
  build:{rollupOptions:{input:{legacy:new URL('./index.html',import.meta.url).pathname,gm204:new URL('./gm204/index.html',import.meta.url).pathname}}}
});
