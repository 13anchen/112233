import {useRef,useState} from 'react';
import {api,readLocalFile} from '../lib/api';
import {extractLocalPaths,pathKey,scanSummary} from '../engine/local-sources';
import {scanFolder} from '../engine/folder-import';
export function useLocalSources({status,onScan,getScan}){
 const registry=useRef(new Map()),userText=useRef(''),[sources,setSources]=useState([]),[errors,setErrors]=useState([]);
 async function register(text){
  userText.current=text;const paths=extractLocalPaths(text),notices=[],failures=[];
  for(const path of paths){
   if(!status?.localFiles){failures.push('当前为在线版，无法读取电脑路径；请在数据面板选择文件夹或ZIP。');continue;}
   try{const g=await api('/api/local/grant',{path});const old=registry.current.get(pathKey(path));if(old)await api('/api/local/revoke',{id:old.id});registry.current.set(pathKey(path),g);registry.current.set(pathKey(g.path),g);notices.push(`已定位 ${g.path}：${g.files.length}个文件，其中${g.files.filter(f=>f.readable).length}个可识别数据文件。`);}catch(e){failures.push(`${path}：${e.message}`);}
  }
  setSources([...new Set(registry.current.values())].map(g=>({path:g.path,files:g.files.length})));setErrors(failures);return [...notices,...failures];
 }
 const get=path=>{const g=registry.current.get(pathKey(path));if(!g)throw new Error('此路径没有由用户在当前对话中提供，请先让用户给出完整位置；不能自行读取其他目录。');return g;};
 function inspect({path,offset=0}){const g=get(path);if(!Number.isInteger(offset)||offset<0)throw new Error('文件清单offset无效');return {summary:`已定位${g.files.length}个文件`,path:g.path,total:g.files.length,files:g.files.slice(offset,offset+80),nextOffset:offset+80<g.files.length?offset+80:null,skipped:g.skipped};}
 async function importData({path,files,replace=false}){
  const g=get(path),wanted=files||g.files.filter(f=>f.readable).map(f=>f.path);
  if(!Array.isArray(wanted)||!wanted.length||wanted.some(p=>typeof p!=='string'||!g.files.some(f=>f.path===p&&f.readable)))throw new Error('请选择目录清单中明确的数据文件，不能读取其他位置');
  const inputs=[];for(const name of wanted){const f=await readLocalFile(g.id,name),root=g.isDirectory?g.path:g.path.replace(/[\\/][^\\/]+$/,'');Object.defineProperty(f,'physicalPath',{value:root.replaceAll('\\','/')+'/'+name});inputs.push(f);}
  const result=await scanFolder(inputs,{previous:replace?null:getScan?.()});result.localSource=g.path;onScan(result);return scanSummary(result);
 }
 return {register,inspect,importData,userText,sources,errors};
}
