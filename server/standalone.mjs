import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {ApiError,cleanSettings,testConnection,chatCompletion,generateReport,sealSettings,unsealSettings} from './provider.mjs';
import {createLocalFiles} from './local-files.mjs';
import {createMLJobs,workspace} from './ml-jobs.mjs';

const projectRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const contentTypes={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.json':'application/json; charset=utf-8','.webmanifest':'application/manifest+json','.woff2':'font/woff2'};

function sendJson(res,status,data,headers={}){
 res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers});
 res.end(JSON.stringify(data));
}
async function readJson(req,limit=300000){
 let size=0;const parts=[];
 for await(const part of req){size+=part.length;if(size>limit)throw new ApiError('请求过大',413);parts.push(part);}
 try{return JSON.parse(Buffer.concat(parts).toString('utf8')||'{}');}catch{throw new ApiError('JSON格式无效');}
}

export function createStandaloneServer({root=projectRoot,secret=process.env.LLM_SESSION_SECRET,publicOrigin=process.env.PUBLIC_ORIGIN||process.env.RENDER_EXTERNAL_URL||'',model=process.env.DEEPSEEK_MODEL||'deepseek-flash',baseUrl=process.env.DEEPSEEK_BASE_URL||'https://api.deepseek.com',production=process.env.NODE_ENV==='production',localFiles=false,provider={testConnection,chatCompletion,generateReport}}={}){
 if(typeof secret!=='string'||secret.length<32)throw new Error('请配置至少32个字符的LLM_SESSION_SECRET；不要使用DeepSeek API密钥代替');
 if(publicOrigin){const u=new URL(publicOrigin);if(u.username||u.password||u.search||u.hash||u.pathname!=='/')throw new Error('PUBLIC_ORIGIN必须是无路径的站点地址');if(production&&u.protocol!=='https:')throw new Error('公开部署必须使用HTTPS');publicOrigin=u.origin;}
 if(production&&!publicOrigin)throw new Error('公开部署需要PUBLIC_ORIGIN，Render可自动使用RENDER_EXTERNAL_URL');
 const ml=createMLJobs();
 const defaults=cleanSettings({model,baseUrl}),clientRoot=path.resolve(root,'dist/client'),local=localFiles&&!production?createLocalFiles():null;
 return http.createServer(async(req,res)=>{
  try{
   const origin=publicOrigin||`http://${req.headers.host}`;
   const url=new URL(req.url,origin),p=url.pathname;
   if(p==='/healthz')return sendJson(res,200,{ok:true,application:'hydrolab-deepseek'});
   if(p.startsWith('/api/')){
    if(p==='/api/ml/status'&&req.method==='GET')return sendJson(res,200,await ml.status());
    const owner=workspace(req,res,origin);
    if(p.startsWith('/api/ml/artifacts/')&&req.method==='GET'){const bytes=await ml.artifact(owner,p.split('/').at(-1));res.writeHead(200,{'Content-Type':'application/zip','Cache-Control':'no-store','Content-Disposition':'attachment; filename=hydrolab-trained-model.zip'});return res.end(bytes);}
    const session=await unsealSettings(req.headers.cookie||'',secret);
    // A public deployment never inherits an owner's local .env or global API key.
    const settings={...defaults,...cleanSettings({baseUrl:session.baseUrl||defaults.baseUrl,model:session.model||defaults.model}),apiKey:session.apiKey||''};
    if(p==='/api/status'&&req.method==='GET')return sendJson(res,200,{mode:local?'local':'hosted',localFiles:!!local,deployment:'standalone',provider:'DeepSeek',keyConfigured:!!settings.apiKey,model:settings.model,baseUrl:settings.baseUrl,csrfToken:'same-origin'});
    if(req.method!=='POST')throw new ApiError('接口不存在',404);
    if(req.headers.origin!==origin||req.headers['x-hydrolab-token']!=='same-origin')throw new ApiError('来源校验失败',403);
    if(!String(req.headers['content-type']||'').toLowerCase().startsWith('application/json'))throw new ApiError('请求必须使用JSON格式',415);
    const limit=p==='/api/ml/jobs'?64*1024*1024:300000;
    if(Number(req.headers['content-length']||0)>limit)throw new ApiError('请求过大',413);
    const body=await readJson(req,limit);
    if(!body||Array.isArray(body)||typeof body!=='object')throw new ApiError('请求必须是JSON对象');
    if(p==='/api/ml/jobs')return sendJson(res,200,await ml.start(owner,body));
    if(p==='/api/ml/job')return sendJson(res,200,ml.get(owner,body.id));
    if(p==='/api/ml/cancel')return sendJson(res,200,ml.cancel(owner,body.id));
    if(p.startsWith('/api/local/')){
     if(!local)throw new ApiError('此版本不能按电脑路径读取文件，请使用数据面板选择文件夹',403);
     if(p==='/api/local/grant')return sendJson(res,200,await local.grant(body.path));
     if(p==='/api/local/revoke'){local.revoke(body.id);return sendJson(res,200,{ok:true});}
     if(p==='/api/local/read'){const bytes=await local.read(body.id,body.path);res.writeHead(200,{'Content-Type':'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});return res.end(bytes);}
    }
    if(p==='/api/settings'){
     const clean=cleanSettings(body);
     if(body.apiKey&&!/^[\x21-\x7E]{8,256}$/.test(body.apiKey))throw new ApiError('API密钥格式无效');
     const next={...clean,apiKey:body.clearKey?'':body.apiKey||settings.apiKey};
     const token=await sealSettings(next,secret);
     return sendJson(res,200,{ok:true,keyConfigured:!!next.apiKey,model:next.model},{'Set-Cookie':`hydrolab_provider=${token}; HttpOnly; ${origin.startsWith('https:')?'Secure; ':''}SameSite=Strict; Path=/; Max-Age=28800`});
    }
    if(p==='/api/test-connection')return sendJson(res,200,await provider.testConnection(settings));
    if(p==='/api/chat')return sendJson(res,200,await provider.chatCompletion(settings,body));
    if(p==='/api/report')return sendJson(res,200,await provider.generateReport(settings,body));
    throw new ApiError('接口不存在',404);
   }
   if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,{Allow:'GET, HEAD'});return res.end();}
   let decoded;try{decoded=decodeURIComponent(p);}catch{throw new ApiError('网址格式无效');}
   if(decoded.includes('\0')||decoded.includes('\\'))throw new ApiError('无效路径',404);
   let file=path.resolve(clientRoot,'.'+decoded);
   if(file!==clientRoot&&!file.startsWith(clientRoot+path.sep))throw new ApiError('未找到文件',404);
   if(decoded.split('/').some(segment=>segment.startsWith('.')))throw new ApiError('未找到文件',404);
   let content;
   try{const info=await fs.stat(file);if(!info.isFile())throw new Error('not a file');content=await fs.readFile(file);}catch{
    if(p.startsWith('/assets/'))throw new ApiError('未找到资源文件，请刷新网页',404);
    file=path.join(clientRoot,'index.html');content=await fs.readFile(file);
   }
   res.writeHead(200,{'Content-Type':contentTypes[path.extname(file)]||'application/octet-stream','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','Cache-Control':p.startsWith('/assets/')?'public,max-age=31536000,immutable':'no-cache'});
   res.end(req.method==='HEAD'?undefined:content);
  }catch(e){sendJson(res,e.status||500,{error:e.status?e.message:'服务器处理失败，请稍后重试'});}
 }).on('close',()=>ml.close());
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const port=Number(process.env.PORT||8080),host=process.env.HOST||'0.0.0.0';
 const server=createStandaloneServer();
 server.listen(port,host,()=>console.log(`HydroLab independent server listening on ${host}:${port}; DeepSeek uses per-browser encrypted sessions.`));
 const close=()=>server.close(()=>process.exit(0));process.on('SIGTERM',close);process.on('SIGINT',close);
}
