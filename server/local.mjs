import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { ApiError,cleanSettings,testConnection,chatCompletion,generateReport } from './provider.mjs';
import {createLocalFiles} from './local-files.mjs';
import {createMLJobs,workspace} from './ml-jobs.mjs';
const ml=createMLJobs(),localFiles=createLocalFiles();
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),port=Number(process.env.PORT||5173);
const envPath=path.join(root,'.env.local');
const env={};for(const filename of ['.env','.env.local']){try{for(const line of(await fs.readFile(path.join(root,filename),'utf8')).split(/\r?\n/)){const m=line.match(/^([A-Z_]+)=(.*)$/);if(m)env[m[1]]=m[2].trim();}}catch{}}
let settings={apiKey:process.env.DEEPSEEK_API_KEY||env.DEEPSEEK_API_KEY||'',...cleanSettings({baseUrl:process.env.DEEPSEEK_BASE_URL||env.DEEPSEEK_BASE_URL,model:process.env.DEEPSEEK_MODEL||env.DEEPSEEK_MODEL})};
const csrf=crypto.randomBytes(24).toString('hex');
const vite=process.argv.includes('--production')?null:await(await import('vite')).createServer({root,server:{middlewareMode:true},appType:'spa'});
function json(res,code,data,headers={}){res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers});res.end(JSON.stringify(data));}
async function readBody(req,limit=300000){let body='';for await(const chunk of req){body+=chunk;if(body.length>limit)throw new ApiError('请求过大',413);}try{return JSON.parse(body||'{}');}catch{throw new ApiError('JSON格式无效');}}
const server=http.createServer(async(req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname;
 if(pathname.startsWith('/api/')){
  try{
   if(req.method==='GET'&&pathname==='/api/ml/status')return json(res,200,await ml.status());
   const owner=workspace(req,res,`http://${req.headers.host}`);
   if(req.method==='GET'&&pathname.startsWith('/api/ml/artifacts/')){const bytes=await ml.artifact(owner,pathname.split('/').at(-1));res.writeHead(200,{'Content-Type':'application/zip','Cache-Control':'no-store','Content-Disposition':'attachment; filename=hydrolab-trained-model.zip'});return res.end(bytes);}
   if(req.method==='GET'&&pathname==='/api/status')return json(res,200,{mode:'local',localFiles:true,provider:'DeepSeek',keyConfigured:!!settings.apiKey,baseUrl:settings.baseUrl,model:settings.model,csrfToken:csrf});
   if(req.method!=='POST')throw new ApiError('接口不存在',404);
   if(req.headers['x-hydrolab-token']!==csrf)throw new ApiError('请求校验失败，请刷新页面',403);
   const origin=req.headers.origin;if(origin&&!['http://127.0.0.1:'+port,'http://localhost:'+port].includes(origin))throw new ApiError('来源不允许',403);
   const body=await readBody(req,pathname==='/api/ml/jobs'?64*1024*1024:300000);
   if(pathname==='/api/ml/jobs')return json(res,200,await ml.start(owner,body));
   if(pathname==='/api/ml/job')return json(res,200,ml.get(owner,body.id));
   if(pathname==='/api/ml/cancel')return json(res,200,ml.cancel(owner,body.id));
   if(pathname==='/api/local/grant')return json(res,200,await localFiles.grant(body.path));
   if(pathname==='/api/local/revoke'){localFiles.revoke(body.id);return json(res,200,{ok:true});}
   if(pathname==='/api/local/read'){const bytes=await localFiles.read(body.id,body.path);res.writeHead(200,{'Content-Type':'application/octet-stream','Cache-Control':'no-store'});return res.end(bytes);}
   if(pathname==='/api/settings'){
    const clean=cleanSettings(body);if(body.apiKey&&(!/^[\x21-\x7E]{8,256}$/.test(body.apiKey)))throw new ApiError('API密钥格式无效');
    settings={...clean,apiKey:body.clearKey?'':body.apiKey||settings.apiKey};
    await fs.writeFile(envPath,`DEEPSEEK_API_KEY=${settings.apiKey}\nDEEPSEEK_BASE_URL=${settings.baseUrl}\nDEEPSEEK_MODEL=${settings.model}\n`,{mode:0o600});
    return json(res,200,{ok:true,keyConfigured:!!settings.apiKey,model:settings.model});
   }
   if(pathname==='/api/test-connection')return json(res,200,await testConnection(settings));
   if(pathname==='/api/chat')return json(res,200,await chatCompletion(settings,body));
   if(pathname==='/api/report')return json(res,200,await generateReport(settings,body));
   throw new ApiError('接口不存在',404);
  }catch(e){return json(res,e.status||500,{error:e.status?e.message:'服务端处理失败，请检查本机配置'});}
 }
 if(vite)return vite.middlewares(req,res);
 try{let file=path.join(root,'dist/client',decodeURIComponent(pathname));if(!file.startsWith(path.join(root,'dist/client')+path.sep))file=path.join(root,'dist/client/index.html');let content;try{content=await fs.readFile(file);}catch{file=path.join(root,'dist/client/index.html');content=await fs.readFile(file);}const ext=path.extname(file);res.writeHead(200,{'Content-Type':{'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png'}[ext]||'application/octet-stream','X-Content-Type-Options':'nosniff'});res.end(content);}catch{res.writeHead(404);res.end('Not found');}
});
server.listen(port,'127.0.0.1',()=>console.log(`HydroLab ready at http://127.0.0.1:${port}\nDeepSeek: ${settings.apiKey?'key configured':'configure in the settings page'}`));
async function close(){ml.close();await vite?.close();server.close();}process.on('SIGINT',close);process.on('SIGTERM',close);
