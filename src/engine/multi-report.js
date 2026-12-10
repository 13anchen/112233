import {MODELS} from './models.js';
const keys=['NSE','KGE','RMSE','PBIAS'];
export function compatibleTrials(trials,result,fingerprint,config){
 return trials.filter(t=>t.dataFingerprint===fingerprint&&t.config.model===config.model&&t.config.area===config.area&&!!t.config.mlIncludeQ===!!config.mlIncludeQ&&t.created!==result?.completedAt);
}
export function reportComparison({choice,result,trials,fingerprint,config}){
 if(!result||choice==='none')return null;
 let baseline;
 if(choice==='initial'&&result.baseline)baseline={source:'本次寻优开始时的参数；优化完成后按相同窗口重新计算基线',parameters:result.baseline.params,metrics:result.baseline.summary};
 if(choice.startsWith('trial:')){const found=compatibleTrials(trials,result,fingerprint,config).find(t=>t.created===choice.slice(6));if(found)baseline={source:'同数据、同模型和同面积的历史试验',createdAt:found.created,parameters:found.params,configuration:found.config,metrics:found.summary};}
 if(!baseline)return null;
 const deltas={};
 for(const group of ['calibration','validation']){
  deltas[group]={};
  for(const key of keys){const a=result.summary[group].eventMean[key],b=baseline.metrics[group].eventMean[key];deltas[group][key]=Number.isFinite(a)&&Number.isFinite(b)?a-b:null;}
  const a=result.summary[group].eventMean.PBIAS,b=baseline.metrics[group].eventMean.PBIAS;
  deltas[group].absolutePBIAS=Number.isFinite(a)&&Number.isFinite(b)?Math.abs(a)-Math.abs(b):null;
 }
 return {baseline,deltas,definition:'逐场等权均值的当前值减基线；NSE/KGE增加、RMSE降低表示改善，水量偏差需看绝对值是否接近0；历史对比不参与参数优化',sameDataFingerprint:fingerprint};
}
export function multiReportMarkdown(evidence,report){
 const n=v=>Number.isFinite(v)?Number(v.toPrecision(7)):'未定义';
 let text=`# 多场洪水模拟分析报告\n\n流域：${evidence.basin.name||'未命名'}\n\n模型：${MODELS[evidence.model.id].name}；步长：1小时；数据指纹：${evidence.dataFingerprint}\n\n## 计算结果\n\n|分组|场次|有效配对小时|平均NSE|平均KGE|平均RMSE (m³/s)|平均PBIAS (%)|\n|---|---:|---:|---:|---:|---:|---:|\n`;
 for(const [group,name]of [['calibration','率定'],['validation','验证']]){const s=evidence.metrics[group];text+=`|${name}|${s.events}|${s.validPairs}|${keys.map(k=>n(s.eventMean[k])).join('|')}|\n`;}
 text+='\n以上指标为逐场等权平均，合并指标与全部逐场指标见证据JSON。验证观测不参与寻优。\n\n## 参数\n\n|参数|含义|单位|数值|\n|---|---|---|---:|\n';
 for(const p of evidence.model.parameters)text+=`|${p.key}|${p.meaning}|${p.unit}|${n(p.value)}|\n`;
 if(evidence.training)text+=`\n训练引擎：${evidence.training.engine}；历史窗口：${evidence.training.settings.lookback}小时；训练样本：${evidence.training.trainingSamples}；历史Q：${evidence.training.includeQ?'启用（滚动预测）':'禁用'}。超参数为预设设置，权重仅用训练组拟合；未自动搜索超参数。\n\n${evidence.training.scope}\n`;
 text+=`\n## 分析重点\n\n${evidence.analysisRequest?.focus||'解释率定与验证表现、洪峰和水量偏差'}\n\n`;
 if(evidence.analysisRequest?.comparison)text+=`## 对比来源\n\n${evidence.analysisRequest.comparison.baseline.source}\n\n${evidence.analysisRequest.comparison.definition}\n\n`;
 text+=`## DeepSeek解释与对比\n\n${report?.content||'尚未收到大语言模型报告；以上仅为数值计算摘要。'}\n\n## 限制\n\n${evidence.limits.map(x=>'- '+x).join('\n')}\n`;
 if(report)text+=`\n响应模型：${report.model}；生成时间：${report.generatedAt}。\n`;
 return text;
}
