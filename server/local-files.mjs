import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import {ApiError} from './provider.mjs';
const ignored=new Set(['.git','.local','.openai','node_modules','dist','__pycache__']);
const blocked=p=>p.split(/[\\/]/).some(n=>n.startsWith('.')||ignored.has(n.toLowerCase())||/^(?:credentials?|secrets?|passwords?|tokens?|密码|密钥)(?:[_.-]|$)/i.test(n))||/\.(pem|key|pfx|p12|kdbx)$/i.test(p);
export const readable=p=>!blocked(p)&&(/\.(csv|xlsx?|npz|shp|dbf|prj|shx|cpg|geojson|zip)$/i.test(p)||path.basename(p).toLowerCase()==='hydrolab-events.json');
const inside=(root,target)=>target===root||(!path.relative(root,target).startsWith('..'+path.sep)&&path.relative(root,target)!=='..'&&!path.isAbsolute(path.relative(root,target)));
export function createLocalFiles(){
 const grants=new Map();
 return {
  async grant(input){
   if(typeof input!=='string'||!path.isAbsolute(input)||input.includes('\0')||/^(?:\\\\|\/\/)/.test(input))throw new ApiError('请提供本机绝对路径，不支持网络共享路径');
   let target,stat;try{target=await fs.realpath(input);stat=await fs.stat(target);}catch{throw new ApiError('路径不存在或无法读取，请核对文件位置');}
   if(target===path.parse(target).root)throw new ApiError('请选择具体数据文件夹，不能读取磁盘根目录');
   if([os.homedir(),path.join(os.homedir(),'Desktop')].some(p=>path.resolve(p).toLowerCase()===target.toLowerCase()))throw new ApiError('请选择桌面或用户目录中的具体流域数据文件夹，不扫描整个用户目录或桌面');
   if(blocked(target)||(!stat.isDirectory()&&!readable(target)))throw new ApiError('该路径不是允许的数据文件或目录，不读取凭据和程序');
   const root=stat.isDirectory()?target:path.dirname(target),files=[],skipped=[];
   const walk=async dir=>{for(const entry of await fs.readdir(dir,{withFileTypes:true})){const full=path.join(dir,entry.name),relative=path.relative(root,full).split(path.sep).join('/');if(blocked(relative))continue;if(entry.isSymbolicLink()){skipped.push(relative+'（链接未读取）');continue;}if(entry.isDirectory())await walk(full);else if(entry.isFile()){const info=await fs.stat(full);files.push({path:relative,size:info.size,readable:readable(relative)});}}};
   if(stat.isDirectory())await walk(target);else files.push({path:path.basename(target),size:stat.size,readable:true});
   const id=crypto.randomUUID();grants.set(id,{root,target,isDirectory:stat.isDirectory(),allowed:new Set(files.filter(f=>f.readable).map(f=>f.path)),expires:Date.now()+3600000});
   return {id,path:target,name:path.basename(target),isDirectory:stat.isDirectory(),files,skipped};
  },
  async read(id,relative){
   const g=grants.get(id);if(!g||g.expires<Date.now())throw new ApiError('路径授权无效或已过期，请重新提供位置',403);
   if(typeof relative!=='string'||path.isAbsolute(relative)||relative.split(/[\\/]/).includes('..'))throw new ApiError('文件路径超出授权范围',403);
   if(!readable(relative))throw new ApiError('仅允许读取受支持的数据格式，不读取凭据文件',403);
   if(!g.allowed.has(relative))throw new ApiError('文件不在用户授权范围内',403);
   const full=path.resolve(g.root,relative);let real;try{real=await fs.realpath(full);}catch{throw new ApiError('数据文件不存在或已移动');}
   if(!inside(g.root,real)||(!g.isDirectory&&real!==g.target)||blocked(path.relative(g.root,real)))throw new ApiError('文件路径超出授权范围',403);
   if(real!==full)throw new ApiError('文件路径已变为链接，请重新选择实际文件',403);
   return fs.readFile(real);
  },
  revoke(id){grants.delete(id);}
 };
}
