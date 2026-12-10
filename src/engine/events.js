import { inspectData } from './data.js';
import { simulate, MODELS } from './models.js';
import { metrics } from './metrics.js';

export const GROUP_NAMES={calibration:'率定',validation:'验证'};
export function eventFingerprint(events){
 let hash=2166136261;
 for(const e of events){
  const texts=[`${e.id}|${e.name}|${e.group}|${e.evalStart}|${e.evalEnd}`, ...e.rows.map(r=>`${r.date}|${r.p}|${r.e}|${r.q}`)];
  for(const s of texts)for(let i=0;i<s.length;i++){hash^=s.charCodeAt(i);hash=Math.imul(hash,16777619);}
 }
 return (hash>>>0).toString(16);
}
export function checkEvents(events,{objective='NSE'}={}){
 const errors=[],warnings=[],details=[],names=new Set(),evaluationTimes=new Map(),historyTimes=new Map();
 let evaluationOverlap=0,historyOverlap=0;
 if(!events.length)errors.push('请批量导入率定和验证场次');
 if(events.length>200)errors.push('单个项目最多200场洪水');
 for(const group of Object.keys(GROUP_NAMES))if(!events.some(e=>e.group===group))errors.push(`至少需要1场${GROUP_NAMES[group]}洪水`);
 for(const e of events){
  const qc=inspectData({rows:e.rows,stepHours:1,synthetic:false});
  const own=[];
  if(!GROUP_NAMES[e.group])own.push('未指定率定/验证分组');
  if(names.has(e.name))own.push('洪水编号重复（同一洪水不能同时用于率定和验证）');names.add(e.name);
  if(!qc.ok)own.push(...qc.errors);
  if(qc.stepHours!==1)own.push('当前场次工作台要求1小时步长');
  const validWindow=Number.isInteger(e.evalStart)&&Number.isInteger(e.evalEnd)&&e.evalStart>=0&&e.evalEnd<=e.rows.length&&e.evalEnd>e.evalStart;
  if(!validWindow)own.push('评价起止范围无效，需在该场数据范围内');
  const observed=validWindow?e.rows.slice(e.evalStart,e.evalEnd).map(r=>r.q).filter(Number.isFinite):[];
  if(observed.length<10)own.push('评价窗口内至少需要10条有效流量观测');
  if(e.group==='calibration'&&objective!=='RMSE'&&observed.length){const mean=observed.reduce((s,n)=>s+n,0)/observed.length;if(observed.reduce((s,n)=>s+(n-mean)**2,0)<=1e-14)own.push(`${objective}率定要求观测流量具有变异性`);}
  if(qc.validQ<e.rows.length)warnings.push(`${e.name}：${e.rows.length-qc.validQ}条Q缺测，评价按有效配对排除`);
  if(e.evalStart===0)warnings.push(`${e.name}：评价从首行开始，没有独立预热历史`);
  if(!e.windowSource)warnings.push(`${e.name}：评价窗口尚未指定来源，请核对起止时间`);
  e.rows.forEach((r,i)=>{
   const old=historyTimes.get(r.date);if(old&&old!==e.id)historyOverlap++;else historyTimes.set(r.date,e.id);
   if(validWindow&&i>=e.evalStart&&i<e.evalEnd){const other=evaluationTimes.get(r.date);if(other&&other!==e.id)evaluationOverlap++;else evaluationTimes.set(r.date,e.id);}
  });
  errors.push(...own.map(x=>`${e.name}：${x}`));
  details.push({id:e.id,name:e.name,group:e.group,rows:e.rows.length,validQ:observed.length,missingQ:e.rows.length-qc.validQ,errors:own});
 }
 if(evaluationOverlap)errors.push(`不同场次的评价窗口有${evaluationOverlap}条重复时刻，请调整窗口以避免重复评价或率定/验证泄漏`);
 if(historyOverlap)warnings.push(`完整输入窗口含${historyOverlap}条重复时刻；仅历史重叠允许，模型逐场重置状态，不拼接事件`);
 return {ok:errors.length===0,errors,warnings,details,evaluationOverlap,historyOverlap,eventCount:events.length,totalRows:events.reduce((s,e)=>s+e.rows.length,0)};
}
const metricKeys=['NSE','KGE','RMSE','PBIAS','peakError','peakLag'];
export function summarizeEvents(evaluated){
 const summary={};
 for(const group of Object.keys(GROUP_NAMES)){
  const selected=evaluated.filter(e=>e.group===group),obs=[],sim=[];
  for(const e of selected)for(let i=e.evalStart;i<e.evalEnd;i++){obs.push(e.rows[i].q);sim.push(e.q[i]);}
  const pooled=metrics(obs,sim);
  // A concatenated peak lag has no physical event-time meaning.
  pooled.peakError=null;pooled.peakLag=null;
  const mean={},counts={};
  for(const key of metricKeys){const values=selected.map(e=>e.metrics[key]).filter(Number.isFinite);counts[key]=values.length;mean[key]=values.length?values.reduce((s,n)=>s+n,0)/values.length:null;}
  summary[group]={events:selected.length,validPairs:pooled.n,eventMean:mean,validMetricEvents:counts,pooled};
 }
 return summary;
}
export function evaluateEvents(events,model,params,area){
 const evaluated=events.map(e=>{
  const q=simulate(model,e.rows,params,area);
  const m=metrics(e.rows.slice(e.evalStart,e.evalEnd).map(r=>r.q),q.slice(e.evalStart,e.evalEnd));
  return {...e,q,metrics:m};
 });
 return {events:evaluated,summary:summarizeEvents(evaluated)};
}
export function batchEvidence({events,config,params,bounds,result,basin}){
 const quality=checkEvents(events,config),ml=MODELS[config.model].family==='ml';
 return {training:result?.metadata||null,schema:'hydrolab-report-evidence-v1',taskType:'多场历史小时洪水模拟与联合率定',createdAt:new Date().toISOString(),dataFingerprint:eventFingerprint(events),basin:{name:basin.values.name,attributes:{...basin.values,area:config.area},sources:basin.provenance},dataset:{events:events.length,rows:quality.totalRows,stepHours:1,synthetic:false},quality:{errors:quality.errors,warnings:quality.warnings},model:{id:config.model,name:MODELS[config.model].name,description:MODELS[config.model].description,source:MODELS[config.model].source,initialStateNote:MODELS[config.model].initialNote,parameters:MODELS[config.model].parameters.map((p,i)=>({key:p.key,meaning:p.name,unit:p.unit,value:params[i],bounds:bounds[i]}))},calibration:{algorithm:result?.algorithm||'尚未率定',objective:config.objective,eventWeighting:ml?'训练按有效小时；验证不参与窗口、标准化和权重拟合。报告单独计算逐场等权与合并指标':'率定场次等权，目标为逐场指标算术平均；验证场次完全不参与目标函数',statePolicy:ml?'逐场构建历史输入、不跨场次；历史Q仅为滞后观测。固定超参数训练，未自动搜索超参数':'每次参数试算均逐场独立初始化并运行完整历史，仅评价指定窗口',generations:config.generations,seed:config.seed,evaluations:result?.evaluations||0},metrics:result?.summary||null,eventMetrics:result?.events.map(e=>({name:e.name,group:e.group,start:e.rows[e.evalStart].date,end:e.rows[e.evalEnd-1].date,...(ml?{availableHistoryHours:e.evalStart,lookback:result?.metadata?.settings.lookback}:{preheatHours:e.evalStart}),windowSource:e.windowSource,metrics:e.metrics})),limits:[...(ml?[result?.metadata?.scope||'模型尚未训练','统计响应不等同物理产汇流时间；缺历史输入的小时不预测。']:[]),'逐场指标按各自评价窗口计算，缺测Q排除，不自动插值。','组汇总分别给出逐场等权平均与有效配对合并指标；合并后不计算跨场峰时差。','验证指标未参与参数优化；反复按验证结果改动设置仍会破坏独立性。','用户提供PET含逐场调整时需披露其来源；不能当作未调整的观测。','仅代表历史模拟；未量化预报不确定性。']};
}
