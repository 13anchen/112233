import {metrics} from './metrics.js';
import {parseTimestamp} from './data.js';
function describe(rows,q,detail=true){
 const paired=rows.map((r,i)=>({...r,sim:q[i],error:r.q===null||!Number.isFinite(q[i])?null:q[i]-r.q}));
 const peak=(field)=>{let best=null;for(const r of paired)if(Number.isFinite(r[field])&&(!best||r[field]>best[field]))best=r;return best?{time:best.date,value:best[field]}:null;};
 return {hours:rows.length,rainTotal:rows.reduce((s,r)=>s+r.p,0),petTotal:rows.reduce((s,r)=>s+r.e,0),rainPeak:peak('p'),observedPeak:peak('q'),simulatedPeak:peak('sim'),metrics:metrics(rows.map(r=>r.q),q),...(detail?{largestErrors:paired.filter(r=>r.error!==null).sort((a,b)=>Math.abs(b.error)-Math.abs(a.error)).slice(0,8).map(({date,p,e,q,sim,error})=>({date,P:p,PET:e,Qobs:q,Qsim:sim,error})),samples:paired.filter((_,i)=>i%Math.max(1,Math.ceil(paired.length/48))===0).map(({date,p,e,q,sim})=>({date,P:p,PET:e,Qobs:q,Qsim:sim}))}:{})};
}
export function resultDetails({result,periodResult,event,start,end,scope,offset=0}){
 if(!result&&!periodResult)throw new Error('尚无计算结果，不能解释不存在的数值；请先明确模型和模拟范围。');
 const available=[...(scope!=='period'?result?.events||[]:[]),...(periodResult&&scope!=='events'?[{id:periodResult.sourceId,name:periodResult.source,rows:periodResult.rows,q:periodResult.q,evalStart:0,evalEnd:periodResult.rows.length,group:'探索性时段'}]:[])];
 const matches=event?available.filter(e=>e.name===event||e.id===event):periodResult&&scope!=='events'?[available.at(-1)]:available;
 if(event&&matches.length>1)throw new Error('该场次同时有完整场次和指定时段结果，请明确scope为events或period');
 if(!matches.length)throw new Error('未找到该场次，请使用当前结果中的完整场次名称');
 if((start||end)&&!event&&matches.length>1)throw new Error('请先指定要解释的场次，不能自动拼接多个洪水');
 if(!Number.isInteger(offset)||offset<0)throw new Error('offset必须为非负整数');
 return {training:scope==='period'?periodResult?.metadata:result?.metadata,summary:'已读取现有结果证据，未重新模拟或率定',totalEvents:matches.length,nextOffset:offset+30<matches.length?offset+30:null,availableEvents:available.map(e=>e.name),events:matches.slice(offset,offset+30).map(e=>{let lo=e.evalStart??0,hi=e.evalEnd??e.rows.length;
  if(start){const t=Date.parse(parseTimestamp(start)),i=e.rows.findIndex(r=>Date.parse(r.date)===t);if(i<0)throw new Error('查询起点不在结果中，请使用数据里的完整小时');lo=i;}
  if(end){const t=Date.parse(parseTimestamp(end))+(String(end).length===10?23*3600000:0),i=e.rows.findIndex(r=>Date.parse(r.date)===t);if(i<0)throw new Error('查询终点不在结果中');hi=i+1;}
  if(hi<=lo)throw new Error('查询窗口起止顺序错误');const rows=e.rows.slice(lo,hi),q=Array.from(e.q.slice(lo,hi));return {name:e.name,group:e.group,start:rows[0]?.date,end:rows.at(-1)?.date,window:'本次查询窗口；不改变原评价指标',...describe(rows,q,matches.length===1)};
 }),parameters:periodResult&&!event?periodResult.params:result?.params,scope:periodResult&&!event?'指定时段探索性历史模拟':'已有逐场结果',limits:['仅据输入和模拟过程诊断，不能直接确定产汇流机制；原因应提出可检验假设。','P/PET为mm/小时段，Q为m³/s；PBIAS正号表示模拟偏高。']};
}
