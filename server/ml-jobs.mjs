import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {ApiError} from './provider.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
export function workspace(req,res,origin){
 const previous=String(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('hydrolab_workspace='))?.split('=')[1];
 if(uuid.test(previous||''))return previous;
 const id=randomUUID();res.setHeader('Set-Cookie',`hydrolab_workspace=${id}; HttpOnly; ${origin.startsWith('https:')?'Secure; ':''}SameSite=Strict; Path=/; Max-Age=31536000`);return id;
}
export function createMLJobs({storage=path.join(root,'.local/ml'),python=process.env.HYDROLAB_PYTHON|| (process.platform==='win32'?'py':'python3')}={}){
 const jobs=new Map();let active=null,starting=false;
 const args=file=>[...(python==='py'?['-3.11']:[]),path.join(root,'server/ml_runner.py'),file];
 async function status(){return new Promise(resolve=>{
  let out='';const proc=spawn(python,args('--status'),{windowsHide:true,stdio:['ignore','pipe','pipe']});
  const timeout=setTimeout(()=>{proc.kill();resolve({availableModels:{},error:'Python探测超时'});},15000);
  proc.stdout.on('data',b=>{out+=b;});proc.on('error',()=>{clearTimeout(timeout);resolve({availableModels:{},error:'未找到Python，请运行安装机器学习环境脚本'});});
  proc.on('close',()=>{clearTimeout(timeout);try{resolve(JSON.parse(out.trim().split('\n').at(-1)).result);}catch{resolve({availableModels:{},error:'Python依赖未就绪，请运行安装机器学习环境脚本'});}});
 });}
 function owned(owner,id){const job=jobs.get(id);if(!job||job.owner!==owner)throw new ApiError('任务不存在',404);return job;}
 const artifactPath=(owner,id)=>{if(!uuid.test(id||''))throw new ApiError('模型编号无效');return path.join(storage,'models',owner,id);};
 async function startJob(owner,body){
  if(active)throw new ApiError('已有机器学习任务运行中，请等待或停止当前任务',409);
  if(!['train','estimate','predict'].includes(body.action))throw new ApiError('机器学习任务类型无效');
  const id=randomUUID(),artifactId=body.action==='train'?randomUUID():body.artifactId;
  const directory=body.action==='estimate'?null:artifactPath(owner,artifactId);
  if(body.action==='predict'){try{await fs.access(path.join(directory,'model.json'));}catch{throw new ApiError('本浏览器的训练模型不存在，请重新训练',404);}}
  const input=path.join(storage,'jobs',id+'.json');await fs.mkdir(path.dirname(input),{recursive:true});
  // Never accept a filesystem destination from a browser or language model.
  await fs.writeFile(input,JSON.stringify({...body,artifactDir:directory}));
  const job={id,owner,artifactId,status:'running',progress:null,error:null,result:null,created:Date.now()};jobs.set(id,job);active=id;
  const proc=spawn(python,args(input),{windowsHide:true,env:{...process.env,PYTHONIOENCODING:'utf-8'},stdio:['ignore','pipe','pipe']});job.process=proc;
  proc.stdout.setEncoding('utf8');proc.stderr.setEncoding('utf8');
  let pending='',stderr='',received=false;
  proc.stdout.on('data',b=>{pending+=b;let i;while((i=pending.indexOf('\n'))>=0){const line=pending.slice(0,i);pending=pending.slice(i+1);try{const message=JSON.parse(line);if(message.type==='progress')job.progress=message;else if(message.type==='error')job.error=message.error;else if(message.type==='result'){job.result={...message.result,artifactId};received=true;}}catch{/* Ignore non-protocol library diagnostics. */}}});
  proc.stderr.on('data',b=>{stderr=(stderr+b).slice(-4000);});
  const finish=async(error)=>{if(job.status==='running'){job.status=error||job.error||!received?'error':'done';job.error=job.error||error||(!received?stderr||'Python未返回结果':null);}if(active===id)active=null;delete job.process;await fs.unlink(input).catch(()=>{});
   // Bound in-memory job history; persisted models remain private to their browser workspace.
   for(const [key,value] of jobs)if(key!==id&&value.status!=='running'&&Date.now()-value.created>3600000)jobs.delete(key);
  };
  proc.on('error',e=>void finish(`无法运行Python：${e.message}`));proc.on('close',code=>void finish(code&& !job.error?stderr||`训练进程退出(${code})`:null));
  return {id};
 }
 async function start(owner,body){if(starting||active)throw new ApiError('已有机器学习任务运行中，请等待或停止当前任务',409);starting=true;try{return await startJob(owner,body);}finally{starting=false;}}
 function get(owner,id){const j=owned(owner,id);return {id:j.id,status:j.status,progress:j.progress,error:j.error,result:j.status==='done'?j.result:null};}
 function cancel(owner,id){const j=owned(owner,id);if(j.status==='running'){j.status='cancelled';j.process?.kill();if(active===id)active=null;}return {ok:true};}
 async function artifact(owner,id){try{return await fs.readFile(path.join(artifactPath(owner,id),'model.zip'));}catch(e){if(e.status)throw e;throw new ApiError('模型文件不存在，请重新训练',404);}}
 return {status,start,get,cancel,artifact,close(){for(const j of jobs.values())j.process?.kill();}};
}
