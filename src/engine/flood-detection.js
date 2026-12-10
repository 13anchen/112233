import {eventFingerprint} from './events.js';
const percentile=(values,p)=>{const a=values.filter(Number.isFinite).sort((x,y)=>x-y);return a.length?a[Math.floor((a.length-1)*p)]:null;};
export const DETECTION_DEFAULTS={minRain:2,dryGap:24,tailHours:12,lookback:12,historyHours:240,maxResponse:48,minRise:0};
export function resolveDetectionSource(sources,source){
 const list=sources.filter(s=>!source||s.id===source||s.name===source||s.source===source);
 if(!list.length)throw new Error('没有可划分的连续小时来源，请先读取数据文件');
 if(list.length>1)throw new Error('存在多个时序来源，请先指定source；不自动拼接文件');
 const input=list[0];if(input.group||input.eventDefinition||input.windowSource||input.detection)throw new Error('该来源已有分组或已分场定义，不能当作连续资料重新划分；请提供原始连续数据');return input;
}
export function assertHumanSelection(events){if(events.some(e=>e.detection&&(!e.selectionConfirmed||!['calibration','validation'].includes(e.group))))throw new Error('候选洪水须由用户在面板选择率定/验证并点击“检查并确认全部数据”；智能体不能替用户确认分组');}
export function detectFloods(input,options={}){
 const settings={...DETECTION_DEFAULTS,...options};
 const limits={minRain:[0,10000],dryGap:[1,336],tailHours:[1,168],lookback:[0,168],historyHours:[0,720],maxResponse:[1,336],minRise:[0,1000000]};
 for(const [key,value]of Object.entries(settings)){if(!limits[key]||!Number.isFinite(value)||value<limits[key][0]||value>limits[key][1]||(key!=='minRain'&&key!=='minRise'&&!Number.isInteger(value)))throw new Error('洪水识别设置无效：'+key);}
 const rows=input.rows;if(!Array.isArray(rows)||rows.length<30)throw new Error('连续数据至少需要30条逐小时记录');
 for(let i=0;i<rows.length;i++){const r=rows[i];if(!Number.isFinite(Date.parse(r.date))||(i&&Date.parse(r.date)-Date.parse(rows[i-1].date)!==3600000))throw new Error('来源必须为连续、无重复的逐小时数据；不能跨缺口划分');if(!Number.isFinite(r.p)||r.p<0||!Number.isFinite(r.e)||r.e<0)throw new Error('降雨/PET缺失或无效，请先修复，不自动补值');if(r.q!==null&&(!Number.isFinite(r.q)||r.q<0))throw new Error('观测流量无效');}
 if(rows.filter(r=>Number.isFinite(r.q)).length<10)throw new Error('缺少足够的观测流量Q，不能可靠识别洪水过程；请补充流量，不会把降雨场次冒充洪水场次');
 const clusters=[];let c=null;
 rows.forEach((r,i)=>{if(r.p<.1)return;if(!c||i-c.end>=settings.dryGap){c={start:i,end:i};clusters.push(c);}else c.end=i;});
 const events=[],rejected=[],globalSpread=(percentile(rows.map(r=>r.q),.95)||0)-(percentile(rows.map(r=>r.q),.1)||0);
 const sourceFingerprint=eventFingerprint([{...input,evalStart:0,evalEnd:rows.length}]);
 for(let k=0;k<clusters.length;k++){
  const c=clusters[k],rain=rows.slice(c.start,c.end+1).reduce((s,r)=>s+r.p,0);if(rain<settings.minRain){rejected.push({start:rows[c.start].date,reason:'累计降雨低于阈值'});continue;}
  const next=clusters[k+1],cap=next?Math.max(c.end+1,next.start-settings.lookback):rows.length;
  const searchEnd=Math.min(cap,c.end+settings.maxResponse+1),before=rows.slice(Math.max(0,c.start-24),c.start).map(r=>r.q);
  const base=percentile(before,.5)??rows.slice(c.start,searchEnd).find(r=>Number.isFinite(r.q))?.q;
  let peak=-1;for(let i=c.start;i<searchEnd;i++)if(Number.isFinite(rows[i].q)&&(peak<0||rows[i].q>rows[peak].q))peak=i;
  const rise=peak<0?0:rows[peak].q-base,required=settings.minRise||Math.max(Math.abs(base||0)*.2,globalSpread*.05,1e-6);
  if(peak<0||rise<required){rejected.push({start:rows[c.start].date,reason:'未识别到超过阈值的流量上涨'});continue;}
  let end=cap,stable=0,closed=false;
  for(let i=Math.max(peak,c.end);i<cap;i++){const r=rows[i];stable=r.p<.1&&Number.isFinite(r.q)&&r.q<=base+.15*rise?stable+1:0;if(stable>=settings.tailHours){end=i+1;closed=true;break;}}
  const start=Math.max(0,c.start-settings.lookback),historyStart=Math.max(0,start-settings.historyHours),warnings=[];
  if(!closed)warnings.push(next?'退水未确认，尾部在下一候选评价起点截断；需核查是否合并过程':'资料尾部未确认充分退水，候选可能不完整');
  if(c.start<24)warnings.push('前期流量基线资料不足24小时');if(start-historyStart<settings.historyHours)warnings.push('可用前期历史少于设置值');
  const observed=rows.slice(start,end).filter(r=>Number.isFinite(r.q));if(observed.length<10){rejected.push({start:rows[c.start].date,reason:'评价窗口有效Q不足10条'});continue;}
  const name=rows[c.start].date.slice(0,13).replaceAll('-','').replace('T','_');
  events.push({id:`flood:${sourceFingerprint}:${c.start}`,name,group:null,rows:rows.slice(historyStart,end),evalStart:start-historyStart,evalEnd:end-historyStart,source:input.source||input.name||input.id,windowSource:'自动候选：雨量间歇、流量上涨与退水规则；待用户核对',selectionConfirmed:false,edits:[],detection:{sourceId:input.id,sourceFingerprint,settings:{...settings},rainStart:rows[c.start].date,rainEnd:rows[c.end].date,rainTotal:rain,baseline:base,peakFlow:rows[peak].q,peakTime:rows[peak].date,rise,requiredRise:required,missingQ:end-start-observed.length,warnings}});
 }
 if(events.length>200)throw new Error('候选超过200场，请调整阈值或缩小连续数据范围后重新识别');
 return {events,settings,sourceId:input.id,sourceFingerprint,rejected,warnings:['候选识别是可调整的启发式规则，不是统一水文标准；雨量不足的上游来水或融雪过程可能漏检。','识别使用观测过程确定候选边界，不是独立的预报能力检验。','尚未选择率定/验证，不会自动随机划分；请逐场核对再确认。']};
}
