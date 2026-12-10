import { MODELS,simulate,defaults,depthToFlow } from './models.js';
import { rng } from './optimizer.js';
export function demoData(stepHours=24){
  const random=rng(20261208),n=stepHours===24?1095:1440,start=Date.UTC(2019,0,1);let wet=0;
  const rows=Array.from({length:n},(_,i)=>{const season=(1+Math.sin(i/(stepHours===24?58:160)))/2;wet=wet*.58+(random()<(stepHours===24?.16:.06)?random()*(stepHours===24?65:14):0);return {date:new Date(start+i*stepHours*3600000).toISOString(),p:+Math.max(0,wet+(random()<.035?random()*(stepHours===24?65:20):0)).toFixed(3),e:+(stepHours===24?1.2+2.5*season:.04+.12*season).toFixed(3),q:null};});
  const id=stepHours===24?'gr4j':'gr4h',truth=stepHours===24?[520,.8,130,3.2]:[450,.08,110,10];
  const q=simulate(id,rows,truth,120);rows.forEach((r,i)=>{r.q=+Math.max(0,q[i]*(.94+.12*random())+.03*random()).toFixed(5);});
  return {name:stepHours===24?'合成示例 · 三年日数据':'合成示例 · 60天小时数据',rows,stepHours,synthetic:true,area:null};
}
export function parseTimestamp(value){
  if(value instanceof Date)return value.toISOString();
  if(typeof value==='number'&&value>20000&&value<100000)return new Date(Math.round((value-25569)*86400000)).toISOString();
  const v=String(value??'').trim().replaceAll('/','-');
  if(!v)throw new Error('存在空时间戳');
  const iso=/^\d{4}-\d{2}-\d{2}$/.test(v)?v+'T00:00:00Z':/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(v)?v.replace(' ','T')+(v.length===16?':00Z':'Z'):v;
  const t=Date.parse(iso);if(!Number.isFinite(t))throw new Error(`无法识别时间：${v.slice(0,40)}`);return new Date(t).toISOString();
}
export function mapRows(raw,mapping,qUnit,area,stepHours){
  function number(v,optional=false){if(v===null||v===undefined||String(v).trim()==='')return optional?null:NaN;return Number(v);}
  return raw.map((r,i)=>{try{const p=number(r[mapping.p]),e=number(r[mapping.e]),q=mapping.q?number(r[mapping.q],true):null;if(!Number.isFinite(p)||!Number.isFinite(e))throw new Error('降雨或潜在蒸散发缺失/非数值');if(p<0||e<0)throw new Error('降雨、潜在蒸散发不能为负值');if(q!==null&&(!Number.isFinite(q)||q<0))throw new Error('流量无效；缺测请留空');return{date:parseTimestamp(r[mapping.date]),p,e,q:q!==null&&qUnit==='mm'?depthToFlow(q,area,stepHours):q};}catch(err){throw new Error(`第${i+2}行：${err.message}`);}});
}
export function inspectData(dataset){
  const rows=dataset.rows,errors=[],warnings=[];if(rows.length<30)errors.push('每段至少需要30条等间隔记录（小时数据为30条逐小时记录，并非30年）；不同洪水请在洪水场次页批量导入');
  let step=0;for(let i=0;i<rows.length;i++){
    const r=rows[i];if(!Number.isFinite(Date.parse(r.date)))errors.push(`第${i+1}行时间无效`);
    if(!Number.isFinite(r.p)||!Number.isFinite(r.e)||r.p<0||r.e<0)errors.push(`第${i+1}行气象输入无效`);
    if(r.q!==null&&(!Number.isFinite(r.q)||r.q<0))errors.push(`第${i+1}行流量无效`);
    if(i){const delta=(Date.parse(r.date)-Date.parse(rows[i-1].date))/3600000;if(i===1)step=delta;if(delta!==step||delta<=0)errors.push('时间必须递增、无重复且间隔固定；不能静默填补缺时段');}
  }
  if(![1,24].includes(step))errors.push('当前版本支持连续1小时或1天输入；请先按合适规则处理其他步长');
  const validQ=rows.filter(r=>Number.isFinite(r.q)).length;if(validQ<rows.length)warnings.push(`${rows.length-validQ}个时段无观测流量，模拟可运行，评价将排除缺测观测`);
  if(dataset.synthetic)warnings.push('合成示例数据仅用于检验流程，不代表真实流域预报能力');
  return {ok:errors.length===0,errors:[...new Set(errors)].slice(0,8),warnings,rows:rows.length,validQ,stepHours:step,start:rows[0]?.date,end:rows.at(-1)?.date,totalPrecip:rows.reduce((s,r)=>s+r.p,0),totalPET:rows.reduce((s,r)=>s+r.e,0)};
}
export function aggregateDaily(dataset){
  if(dataset.stepHours!==1)throw new Error('只有完整小时数据可以聚合为日数据');
  const groups=new Map();for(const r of dataset.rows){const key=r.date.slice(0,10);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);}
  const rows=[];for(const[key,rs]of groups){if(rs.length!==24||rs[0].date.slice(11,13)!=='00'||rs[23].date.slice(11,13)!=='23')throw new Error(`${key}不足完整24小时，无法生成完整日值`);rows.push({date:key+'T00:00:00.000Z',p:rs.reduce((s,r)=>s+r.p,0),e:rs.reduce((s,r)=>s+r.e,0),q:rs.every(r=>Number.isFinite(r.q))?rs.reduce((s,r)=>s+r.q,0)/24:null});}
  return {...dataset,rows,stepHours:24,name:dataset.name+' · 日聚合'};
}
export function summarize(dataset,config){const qc=inspectData(dataset);return {...qc,name:dataset.name,synthetic:dataset.synthetic,area:config.area,model:config.model,modelName:MODELS[config.model].name,warmup:config.warmup,calibrationEndIndex:config.split,observationUnit:'m³/s',meteorologyUnit:'mm/时段',timeConvention:'无时区时间按流域本地钟面值解析；日聚合以该钟面00:00为界'};}
