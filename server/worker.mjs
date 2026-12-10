import { cleanSettings,testConnection,chatCompletion,sealSettings,unsealSettings,ApiError,generateReport } from './provider.mjs';
import { ASSETS } from '../.local/assets.mjs';
const json=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}});
export default {async fetch(request,env){
 const url=new URL(request.url),p=url.pathname;
 if(p.startsWith('/api/')){
  try{
   const session=env.LLM_SESSION_SECRET?await unsealSettings(request.headers.get('Cookie')||'',env.LLM_SESSION_SECRET):{};
   const settings={apiKey:session.apiKey||env.DEEPSEEK_API_KEY||'',...cleanSettings({baseUrl:session.baseUrl||env.DEEPSEEK_BASE_URL,model:session.model||env.DEEPSEEK_MODEL})};
   if(p==='/api/status'&&request.method==='GET')return json({mode:'hosted',provider:'DeepSeek',keyConfigured:!!settings.apiKey,model:settings.model,baseUrl:settings.baseUrl,csrfToken:'same-origin'});
   if(request.method!=='POST')throw new ApiError('接口不存在',404);
   if(request.headers.get('Origin')!==url.origin||request.headers.get('X-Hydrolab-Token')!=='same-origin')throw new ApiError('来源校验失败',403);
   if(Number(request.headers.get('Content-Length')||0)>300000)throw new ApiError('请求过大',413);
   const raw=await request.text();if(raw.length>300000)throw new ApiError('请求过大',413);const body=JSON.parse(raw||'{}');
   if(p==='/api/settings'){
    if(!env.LLM_SESSION_SECRET)throw new ApiError('服务器缺少会话加密配置',503);
    const clean=cleanSettings(body);if(body.apiKey&&!/^[\x21-\x7E]{8,256}$/.test(body.apiKey))throw new ApiError('API密钥格式无效');
    const next={...clean,apiKey:body.clearKey?'':body.apiKey||settings.apiKey};
    const token=await sealSettings(next,env.LLM_SESSION_SECRET);
    return json({ok:true,keyConfigured:!!next.apiKey,model:next.model},200,{'Set-Cookie':`hydrolab_provider=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=28800`});
   }
   if(p==='/api/test-connection')return json(await testConnection(settings));
   if(p==='/api/chat')return json(await chatCompletion(settings,body));
   if(p==='/api/report')return json(await generateReport(settings,body));
   throw new ApiError('接口不存在',404);
  }catch(e){return json({error:e.status?e.message:'服务端请求处理失败'},e.status||500);}
 }
 let asset=ASSETS[p]||(!p.startsWith('/assets/')?ASSETS['/index.html']:null);
 if(!asset)return new Response('Not found',{status:404});
 return new Response(Uint8Array.from(atob(asset.body),c=>c.charCodeAt(0)),{headers:{'Content-Type':asset.type,'X-Content-Type-Options':'nosniff','Cache-Control':p.startsWith('/assets/')?'public,max-age=31536000,immutable':'no-cache','Referrer-Policy':'same-origin'}});
}};
