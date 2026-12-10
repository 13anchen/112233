import {Reader,BlobWriter,ZipReader} from '@zip.js/zip.js';

const usable=/\.(npz|shp|dbf|prj|shx|cpg|geojson|csv|xlsx?)$/i;
export function safeRelativePath(name){const parts=String(name).replaceAll('\\','/').split('/');if(parts.some(p=>p==='..')||/^[A-Za-z]:|^\//.test(name))throw new Error('压缩包文件相对路径无效');return parts.filter(p=>p&&p!=='.').join('/');}
export async function readZipFiles(file,{onProgress=()=>{},include=name=>usable.test(name)||/(?:^|[\/\\])hydrolab-events\.json$/i.test(name)}={}){
 // Seek directly within the local File; never call its whole-file arrayBuffer().
 const blob=typeof file.slice==='function'?file:new Blob([await file.arrayBuffer()]);
 class SliceReader extends Reader{constructor(){super();this.size=blob.size;}async readUint8Array(offset,length){return new Uint8Array(await blob.slice(offset,offset+length).arrayBuffer());}}
 const reader=new ZipReader(new SliceReader(),{useWebWorkers:false,checkSignature:true});
 const files=[];
 try{
  for await(const entry of reader.getEntriesGenerator()){
   if(entry.directory||/(?:^|\/)__MACOSX\//.test(entry.filename))continue;
   const name=safeRelativePath(entry.filename),needed=include(name);onProgress({stage:'archive',name,files:files.length+1,bytes:0,totalBytes:entry.uncompressedSize});
   if(!needed){files.push({name,size:entry.uncompressedSize,arrayBuffer:async()=>{throw new Error('未识别用途的文件不解压读取');},text:async()=>{throw new Error('未识别用途的文件不解压读取');}});continue;}
   const data=await entry.getData(new BlobWriter(),{useWebWorkers:false,checkSignature:true,onprogress:(bytes,totalBytes)=>onProgress({stage:'archive',name,files:files.length+1,bytes,totalBytes})});
   files.push({name,size:data.size,slice:(a,b)=>data.slice(a,b),arrayBuffer:()=>data.arrayBuffer(),text:()=>data.text()});
   // Allow UI progress to paint between entries, even with cached local files.
   await new Promise(resolve=>setTimeout(resolve,0));
  }
 }catch(e){throw new Error(`ZIP读取失败：${/unsafe filename/i.test(e.message)?'文件路径不安全':e.message}`);}finally{await reader.close();}
 return files;
}
