import {parseTimestamp} from './data.js';
import {MODELS,simulate} from './models.js';
import {metrics} from './metrics.js';
function bound(value,end=false){if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d{3})?)?Z?)?$/.test(value))throw new Error('起止时间须为日期或整点时间，不接受模糊描述');const stamp=Date.parse(parseTimestamp(value));if(new Date(stamp).toISOString().slice(0,10)!==value.slice(0,10))throw new Error('起止日期无效');if(stamp%3600000)throw new Error('起止时间必须与整点小时对齐');return stamp+(end&&value.length===10?23*3600000:0);}
export function periodSources(events,dataset){return [...events.map(e=>({id:e.id,name:e.name,rows:e.rows})),...(dataset&&!dataset.synthetic&&dataset.stepHours!==24&&dataset.rows.length?[{id:'continuous',name:dataset.name,rows:dataset.rows}]:[])];}
export function periodEvidence(value,basin){return {training:value.metadata||null,schema:'hydrolab-report-evidence-v1',scope:'用户指定时段的探索性历史模拟，不是新增率定或独立验证',basin:{values:basin.values,provenance:basin.provenance},dataset:{source:value.source,start:value.start,end:value.end,rows:value.rows.length,stepHours:1,synthetic:false},historyInput:{kind:value.metadata?'此前实测Q滞后输入':'物理模型前期预热',hours:value.preheatHours,start:value.preheatStart,availableHistoryHours:value.availableHistoryHours},model:{id:value.model,name:MODELS[value.model].name,parameters:MODELS[value.model].parameters.map((p,i)=>({key:p.key,value:value.params[i],unit:p.unit,meaning:p.name}))},metrics:{period:value.metrics},limits:value.warnings,analysisRequest:{focus:value.metadata?'解释Q滞后滚动预测在指定时段的拟合表现及有效评价范围，不将其表述为降雨驱动的开环预报。':'解释用户指定时段的过程拟合、洪峰时序和水量偏差，说明物理预热及数据覆盖局限。'}};}
export function simulatePeriod({events=[],dataset,model,params,area,start,end,source,prepareOnly=false}){
 const lo=bound(start),hi=bound(end,true);if(hi<lo)throw new Error('起止时间顺序错误');if(!MODELS[model]||MODELS[model].stepHours!==1)throw new Error('指定时段模拟只支持小时模型');if(!(area>0&&Number.isFinite(area))&&!prepareOnly)throw new Error('请确认真实流域面积');
 let candidates=periodSources(events,dataset).filter(s=>s.rows.length&&Date.parse(s.rows[0].date)<=lo&&Date.parse(s.rows.at(-1).date)>=hi);
 if(source)candidates=candidates.filter(s=>s.id===source||s.name===source);
 if(!candidates.length)throw new Error('已导入的数据没有覆盖该范围，请先导入对应时段的连续小时数据');if(candidates.length>1)throw new Error('多个数据来源覆盖该时段，请指定source（场次名称或来源编号），不能自动拼接或择优');
 const input=candidates[0];if(input.id==='continuous'&&dataset.qUnit==='mm'&&Math.abs(dataset.convertedAtArea-area)>1e-8)throw new Error('流量按旧面积换算，请用当前流域面积重新导入原始深度数据');const first=input.rows.findIndex(r=>Date.parse(r.date)===lo),last=input.rows.findIndex(r=>Date.parse(r.date)===hi);
 if(first<0||last<first)throw new Error('指定起止小时缺失，不能插值或取邻近时段');const history=input.rows.slice(0,last+1);
 for(let i=0;i<history.length;i++){const r=history[i];if(!Number.isFinite(Date.parse(r.date))||(i&&Date.parse(r.date)-Date.parse(history[i-1].date)!==3600000))throw new Error('来源数据存在缺失、重复或非连续小时，无法可靠预热');if(!Number.isFinite(r.p)||r.p<0||!Number.isFinite(r.e)||r.e<0||(r.q!==null&&(!Number.isFinite(r.q)||r.q<0)))throw new Error('来源数据有无效气象或流量值，请先在数据管理修复');}
 if(prepareOnly)return {input,history,first,last};
 const q=Array.from(simulate(model,history,params,area)).slice(first),rows=history.slice(first);
 return {source:input.name,sourceId:input.id,start:rows[0].date,end:rows.at(-1).date,model,params:[...params],area,rows,q,metrics:metrics(rows.map(r=>r.q),q),preheatHours:first,preheatStart:history[0].date,completedAt:new Date().toISOString(),warnings:[...(first<240?['可用预热少于240小时，初始状态可能影响结果；240小时也不保证全部流域充分预热。']:[]),'本次为指定时段探索性历史模拟，没有重新率定，也不作为新增独立验证。']};
}
