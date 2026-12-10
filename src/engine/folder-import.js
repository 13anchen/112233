import {readZipFiles} from './archive-import.js';
import {readEventFiles} from './event-import.js';
import {checkEvents} from './events.js';
import {readNpz} from './npz.js';
import {spatialNpz,readShapefiles} from './basin.js';
import {geoLayers,readMapTable} from './map-layers.js';

const basename=p=>p.split('/').at(-1);
const clean=p=>{const parts=String(p).replaceAll('\\','/').split('/');if(parts.some(x=>x==='..')||/^[A-Za-z]:|^\//.test(p))throw new Error('文件相对路径无效');return parts.filter(x=>x&&x!=='.').join('/');};
const pathFor=f=>clean(f.webkitRelativePath||f.name);
const named=(file,name)=>({name,size:file.size,physicalPath:file.physicalPath,...(file.slice?{slice:(a,b)=>file.slice(a,b)}:{}),arrayBuffer:()=>file.arrayBuffer(),text:()=>file.text()});
const bytesFile=(data,name)=>({name,size:data.byteLength,arrayBuffer:async()=>data.slice().buffer,text:async()=>new TextDecoder().decode(data)});
export function mergeFolderFiles(old,incoming,missingPaths=[]){
 const map=new Map(old.map(f=>[pathFor(f),f]));
 for(const f of incoming){let p=pathFor(f);if(!map.has(p)&&!p.includes('/')){const targets=missingPaths.filter(x=>basename(x).toLowerCase()===p.toLowerCase());if(targets.length===1)p=targets[0];else{const same=[...map.keys()].filter(x=>basename(x).toLowerCase()===p.toLowerCase());if(!targets.length&&same.length===1)p=same[0];}}map.set(p,named(f,p));}
 return [...map.values()];
}
export async function scanFolder(input,{onProgress=()=>{},previous=null}={}){
 let files=[];const inventory=[],issues=[],warnings=[],missingPaths=[],spatial=[],mapLayers={stations:[],rivers:[],boundaries:[]};
 const addLayers=r=>{for(const k of ['stations','rivers','boundaries'])mapLayers[k].push(...r[k]);warnings.push(...r.warnings);};
 for(const original of input){
  const name=pathFor(original);
  if(/\.zip$/i.test(name)){
   inventory.push({path:name,kind:'archive',status:'已展开检查',size:original.size});
   try{const archive=await readZipFiles(original,{onProgress});
    const prefix=name.replace(/\.zip$/i,'');for(const f of archive)files.push({...named(f,clean(prefix+'/'+f.name)),physicalPath:original.physicalPath?original.physicalPath+'!/'+f.name:undefined});
   }catch(e){issues.push(`${name}：${e.message}`);}
  }else files.push(named(original,name));
  onProgress({stage:'inventory',files:files.length,name});if(files.length%25===0)await new Promise(resolve=>setTimeout(resolve,0));
 }
 if(previous){for(const f of files){const old=previous.files.find(x=>x.name===f.name);if(old?.physicalPath&&f.physicalPath&&old.physicalPath!==f.physicalPath)throw new Error(`不同目录存在同名文件 ${f.name}，请明确要补充还是替换整个数据来源`);}files=mergeFolderFiles(previous.files,files,previous.missingPaths);}
 const seen=new Set();for(const f of files){if(seen.has(f.name.toLowerCase()))throw new Error(`文件相对路径重复：${f.name}`);seen.add(f.name.toLowerCase());}
 const byPath=new Map(files.map(f=>[f.name.toLowerCase(),f]));
 for(const f of files){const kind=/\.npz$/i.test(f.name)?'npz':/\.(shp|dbf|prj|shx|cpg)$/i.test(f.name)?'shape':/\.geojson$/i.test(f.name)?'map':/\.(csv|xlsx?)$/i.test(f.name)?'events':/(?:^|\/)hydrolab-events\.json$/i.test(f.name)?'manifest':'other';inventory.push({path:f.name,size:f.size,kind,status:kind==='other'?'未使用：格式或用途未识别':'待检查'});}
 const inventoryByPath=new Map(inventory.map(f=>[f.path,f]));
 const mark=(path,status)=>{inventoryByPath.get(path).status=status;onProgress({stage:'inspect',name:path,status,files:files.length});};
 for(const f of files.filter(f=>/\.npz$/i.test(f.name))){try{onProgress({stage:'inspect',name:f.name,files:files.length});const bundle=spatialNpz(readNpz(await f.arrayBuffer()),basename(f.name));bundle.source=f.name;spatial.push({path:f.name,bundle});mark(f.name,'已识别空间属性，可预览');}catch(e){issues.push(`${f.name}：${e.message}`);mark(f.name,'解析失败');}}
 const stems=new Set(files.filter(f=>/\.(shp|dbf|prj|shx|cpg)$/i.test(f.name)).map(f=>f.name.slice(0,-4).toLowerCase()));
 for(const stem of stems){const parts=['shp','dbf','prj','shx','cpg'].map(ext=>byPath.get(stem+'.'+ext)).filter(Boolean);const display=parts[0].name.slice(0,-4);const missing=['shp','dbf','prj'].filter(ext=>!byPath.has(stem+'.'+ext));
  if(missing.length){for(const ext of missing){const p=display+'.'+ext;missingPaths.push(p);issues.push(`缺少 Shapefile 配套文件：${p}（须与主文件同目录同名）`);}parts.forEach(f=>mark(f.name,'缺少配套文件'));continue;}
  try{const bundle=await readShapefiles(parts.map(f=>named(f,basename(f.name))));bundle.source=parts.map(f=>f.name).join(', ');const layers=geoLayers({type:'FeatureCollection',features:bundle.records.map(r=>({type:'Feature',geometry:r.geometry,properties:r.properties}))},display+'.shp');addLayers(layers);bundle.records=bundle.records.filter(r=>['Polygon','MultiPolygon'].includes(r.geometry?.type));if(bundle.records.length)spatial.push({path:display+'.shp',bundle});parts.forEach(f=>mark(f.name,`配套完整 · ${layers.stations.length}站点 / ${layers.rivers.length}河道 / ${layers.boundaries.length}面`));}catch(e){issues.push(`${display}.shp：${e.message}`);parts.forEach(f=>mark(f.name,'解析失败'));}
 }
 for(const f of files.filter(f=>/\.geojson$/i.test(f.name))){try{const layers=geoLayers(JSON.parse(await f.text()),f.name);addLayers(layers);mark(f.name,`已识别 ${layers.stations.length}站点 / ${layers.rivers.length}河道 / ${layers.boundaries.length}面`);}catch(e){issues.push(`${f.name}：${e.message}`);mark(f.name,'地图图层解析失败');}}
 const manifests=[];for(const f of files.filter(f=>/(?:^|\/)hydrolab-events\.json$/i.test(f.name))){try{const manifest=JSON.parse(await f.text());if(manifest.schema!=='hydrolab-events-v1'||!Array.isArray(manifest.events))throw new Error('清单格式或版本无效');const prefix=f.name.slice(0,-'hydrolab-events.json'.length);for(const event of manifest.events){event.file=clean(prefix+event.file);if(!byPath.has(event.file.toLowerCase())){missingPaths.push(event.file);issues.push(`场次清单缺少文件：${event.file}`);}}manifests.push({manifest,path:f.name});mark(f.name,'已读取场次与评价窗口清单');}catch(e){issues.push(`${f.name}：${e.message}`);mark(f.name,'清单无效');}}
 const loaded={events:[],warnings,area:null,basinName:null};
 for(const f of files.filter(f=>/\.(csv|xlsx?)$/i.test(f.name))){try{
  const layerTable=await readMapTable(f);if(layerTable){addLayers(layerTable);inventoryByPath.get(f.name).kind='stations';mark(f.name,`已识别 ${layerTable.stations.length}个站点${layerTable.warnings.length?'，部分坐标需补充':''}`);if(!layerTable.otherSheets?.length)continue;}
  const owners=manifests.filter(m=>m.manifest.events.some(e=>e.file.toLowerCase()===f.name.toLowerCase()));if(owners.length>1)throw new Error('多个清单同时引用此文件，请保留一份明确的场次定义');
  const m=owners[0];const payload=m?{...m.manifest,events:m.manifest.events.filter(e=>e.file.toLowerCase()===f.name.toLowerCase()).map(e=>({...e,file:f.name}))}:null;
  const inputs=payload?[f,bytesFile(new TextEncoder().encode(JSON.stringify(payload)),'hydrolab-events.json')]:[f];
  const parsed=await readEventFiles(inputs,undefined,{excludeSheets:layerTable?.stationSheets||[]});
  if(parsed.events.every(e=>e.rows.every(r=>r.q===null)))issues.push(`${f.name}：缺少可用 Q 观测流量列或全为空，无法率定和验证；请补充同一小时对应的流量，不会自动生成观测值`);
  if(Number.isFinite(parsed.area)&&parsed.area>0){if(loaded.area!==null&&Math.abs(parsed.area-loaded.area)/loaded.area>.01)throw new Error('不同数据文件的流域面积相差超过1%，请核对');loaded.area=parsed.area;loaded.basinName=parsed.basinName||loaded.basinName;}
  loaded.events.push(...parsed.events.map((e,i)=>({...e,id:f.name+'::'+i+'::'+e.id})));warnings.push(...parsed.warnings);
  mark(f.name,`已识别 ${parsed.events.length} 场，待预览确认`);
 }catch(e){issues.push(`${f.name}：${e.message}；时序需在同一表中包含时间、P降雨、PET蒸发、Q流量，单位为mm/小时段、m³/s`);mark(f.name,'需检查或补充列');}}
 const quality=checkEvents(loaded.events);issues.push(...quality.errors);
 if(loaded.events.reduce((s,e)=>s+e.rows.length,0)>250000)throw new Error('累计超过250000条小时记录，请缩小范围');
 return {files,inventory,spatial,mapLayers,loaded,quality,issues:[...new Set(issues)],warnings:[...new Set([...warnings,...quality.warnings])],missingPaths:[...new Set(missingPaths)]};
}
