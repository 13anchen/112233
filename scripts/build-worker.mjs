import fs from 'node:fs/promises';
import path from 'node:path';
const root=process.cwd(),assets={};
async function walk(dir){for(const ent of await fs.readdir(dir,{withFileTypes:true})){const p=path.join(dir,ent.name);if(ent.isDirectory())await walk(p);else{const key='/'+path.relative('dist/client',p).split(path.sep).join('/');assets[key]={type:{'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon'}[path.extname(p)]||'application/octet-stream',body:(await fs.readFile(p)).toString('base64')};}}}
await walk('dist/client');await fs.mkdir('.local',{recursive:true});await fs.writeFile('.local/assets.mjs','export const ASSETS='+JSON.stringify(assets)+';');
const {createRequire}=await import('node:module');
const viteRequire=createRequire(import.meta.resolve('vite'));
const {build}=viteRequire('esbuild');
await fs.mkdir('dist/server',{recursive:true});await build({entryPoints:['server/worker.mjs'],outfile:'dist/server/index.js',bundle:true,format:'esm',platform:'browser',target:'es2022',minify:true});
console.log('Built static UI and server-backed DeepSeek Worker.');
