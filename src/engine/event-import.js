import { mapRows } from './data.js';
import {readZipFiles} from './archive-import.js';

export function assertSpatialAreaMatches(basin,importedArea){
 const spatial=Number(basin?.values?.area);
 if(!basin?.confirmedAt||!basin?.kind||!(spatial>0)||!Number.isFinite(importedArea)||importedArea<=0)return;
 const difference=Math.abs(importedArea-spatial)/spatial;
 if(difference>.01)throw new Error(`场次包面积${importedArea.toFixed(6)} km²与已确认空间面积${spatial.toFixed(6)} km²相差超过1%，请先在空间数据中核对是否同一流域及面积来源；本次导入未应用`);
}
const groupFor=s=>/验证|测试|validation|test/i.test(s)?'validation':/率定|训练|calibration|train/i.test(s)?'calibration':null;
const idFor=s=>s.match(/(?:^|[/\\])(\d{8})(?:_|\.|$)/)?.[1]||s.split(/[/\\]/).at(-1).replace(/\.[^.]+$/,'');
export function tableToEvents(raw,{name,group,windows={},areaWeights=null}={}){
 if(!raw.length)return {events:[],warnings:[]};
 const headers=Object.keys(raw[0]);
 const find=patterns=>headers.find(h=>patterns.some(p=>p.test(h.trim())))||'';
 const mapping={date:find([/^date$/i,/^time$/i,/^时间$/,/^日期$/]),p:find([/^p$/i,/^rain/i,/^precip/i,/^降雨$/,/^降水$/]),e:find([/^pet$/i,/^et0?$/i,/^蒸发$/,/潜在蒸散/]),q:find([/^q(?:\||$)/i,/^flow$/i,/^qobs$/i,/^流量$/])};
 const eventCol=find([/^event_id$/i,/^event$/i,/^洪水编号$/,/^场次$/]);
 const distributed=headers.some(h=>/^P\|subbasin_/i.test(h));
 if(!mapping.date||(!distributed&&(!mapping.p||!mapping.e)))return {events:[],warnings:[]};
 if(distributed&&!areaWeights)throw new Error(`${name}：子流域输入缺少面积表，不能直接相加或取算术平均`);
 const grouped=new Map(),warnings=[];
 raw.forEach((r,i)=>{
  const event=String(eventCol?r[eventCol]:idFor(name));
  if(!grouped.has(event))grouped.set(event,[]);
  let row={...r};
  if(distributed){
   let sumP=0,sumET=0;
   for(const [key,weight]of Object.entries(areaWeights)){
    const p=r[`P|${key}`],et=r[`ET|${key}`];
    if(p===null||p===''||et===null||et===''||!Number.isFinite(Number(p))||!Number.isFinite(Number(et))||Number(p)<0||Number(et)<0)throw new Error(`${name} 第${i+2}行 ${key}气象值无效`);
    sumP+=Number(p)*weight;sumET+=Number(et)*weight;
   }
   row.P=sumP;row.PET=sumET;
  }
  if(mapping.q&&row[mapping.q]!==null&&row[mapping.q]!==''&&Number(row[mapping.q])<0){warnings.push(`${name}第${i+2}行流量${row[mapping.q]}转为空白观测，不插值、不置零`);row[mapping.q]=null;}
  grouped.get(event).push(row);
 });
 return {warnings,events:[...grouped].map(([event,records])=>{
  const rows=mapRows(records,distributed?{...mapping,p:'P',e:'PET'}:mapping,'m3s',1,1);
  const preset=windows[event];
  let evalStart=0,evalEnd=rows.length;
  if(preset){
   const findTime=t=>rows.findIndex(r=>r.date.slice(0,19)===String(t).replace(' ','T').slice(0,19));
   evalStart=findTime(preset.start);evalEnd=findTime(preset.end)+1;
   if(evalStart<0||evalEnd<=0)throw new Error(`${event}的评价窗口不在输入时间范围内`);
  }
  return {id:`${group}:${event}`,name:event,group,eventDefinition:!!eventCol||!!preset||!!group,rows,evalStart,evalEnd,windowSource:preset?.source||'',source:name,edits:[]};
 })};
}
async function parseCsv(text){const Papa=(await import('papaparse')).default;const parsed=Papa.parse(text,{header:true,skipEmptyLines:'greedy'});if(parsed.errors.length)throw new Error(parsed.errors[0].message);return parsed.data;}
export async function readEventFiles(files,defaultGroup,{excludeSheets=[]}={}){
 let events=[],warnings=[],area=null,basinName=null;
 const entries=[];
 for(const file of files){
  if(/\.zip$/i.test(file.name)){
   const wanted=name=>/\.(csv|xlsx?)$/i.test(name)||/(?:^|[\/\\])hydrolab-events\.json$/i.test(name);
   const archive=await readZipFiles(file,{include:wanted});
   for(const f of archive)if(wanted(f.name))entries.push({name:f.name,file:f});
  }else entries.push({name:file.name,file});
 }
 let windows={},manifest=null;
 const manifestEntry=entries.find(e=>/(?:^|\/)hydrolab-events\.json$/i.test(e.name));
 if(manifestEntry){manifest=JSON.parse(await manifestEntry.file.text());if(manifest.schema!=='hydrolab-events-v1')throw new Error('场次清单版本无效');windows=manifest.windows||{};area=manifest.area_km2;basinName=manifest.basinName;warnings.push(...(manifest.notes||[]).map(String));}
 const importedNames=new Set();
 for(const entry of entries){
  if(/\.json$/i.test(entry.name))continue;
  if(manifest&&!(manifest.events||[]).some(e=>e.file===entry.name))continue;
  const specification=manifest?.events.find(e=>e.file===entry.name);
  const baseGroup=specification?.group||defaultGroup||groupFor(entry.name);
  if(/\.csv$/i.test(entry.name)){
   const parsed=tableToEvents(await parseCsv(await entry.file.text()),{name:entry.name,group:baseGroup,windows});
   if(!parsed.events.length)throw new Error(`${entry.name}未识别到date/P/PET/Q列`);
   events.push(...parsed.events);warnings.push(...parsed.warnings);importedNames.add(entry.name);
  }else if(/\.xlsx?$/i.test(entry.name)){
   // Keep numeric Excel serials: constructing JS Date objects here applies the
   // machine timezone and shifts basin-local wall-clock evaluation windows.
   const XLSX=await import('xlsx');const book=XLSX.read(await entry.file.arrayBuffer(),{type:'array',cellDates:false});
   let areaWeights=null;
   const attributes=book.SheetNames.find(n=>/子流域属性/.test(n)&&!/归一化/.test(n));
   if(attributes){const a=XLSX.utils.sheet_to_json(book.Sheets[attributes],{defval:null}),pairs=a.filter(r=>/^subbasin_\d+$/.test(r.subbasin_index)&&Number(r.area)>0).map(r=>[r.subbasin_index,Number(r.area)]);const total=pairs.reduce((s,[,v])=>s+v,0);if(pairs.length&&new Set(pairs.map(([k])=>k)).size!==pairs.length)throw new Error('子流域面积编号重复');if(total>0){areaWeights=Object.fromEntries(pairs.map(([k,v])=>[k,v/total]));area=total;}}
   let count=0;
   for(const name of book.SheetNames){
    if(excludeSheets.includes(name))continue;
    if(/日数据|日尺度/.test(name))continue;
    const raw=XLSX.utils.sheet_to_json(book.Sheets[name],{defval:null});
    const parsed=tableToEvents(raw,{name:`${entry.name}/${name}`,group:defaultGroup||groupFor(name)||baseGroup,windows,areaWeights});
    events.push(...parsed.events);warnings.push(...parsed.warnings);count+=parsed.events.length;
   }
   if(!count)throw new Error(`${entry.name}未识别到小时场次表。支持date、P、PET、Q及event_id列`);
   importedNames.add(entry.name);
  }
 }
 if(manifest)for(const e of manifest.events||[])if(!importedNames.has(e.file))throw new Error(`清单中缺少文件：${e.file}`);
 if(!events.length)throw new Error('没有找到可导入的场次数据');
 if(events.reduce((s,e)=>s+e.rows.length,0)>250000)throw new Error('场次项目最多250000条小时记录');
 if(events.some(e=>!e.group))warnings.push('部分场次未识别分组，请在场次表选择率定或验证');
 return {events,warnings,area,basinName};
}
