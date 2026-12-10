export function metrics(observed,simulated){
  const pairs=observed.map((o,i)=>[o,simulated[i],i]).filter(([o,s])=>Number.isFinite(o)&&Number.isFinite(s));
  const n=pairs.length;if(n<3)return {n,NSE:null,KGE:null,RMSE:null,PBIAS:null,peakError:null,peakLag:null};
  const mo=pairs.reduce((s,[o])=>s+o,0)/n,ms=pairs.reduce((s,[,q])=>s+q,0)/n;
  let vo=0,vs=0,cov=0,se=0,sumO=0,sumS=0,maxO=-Infinity,maxS=-Infinity,io=0,is=0;
  for(const[o,s,i]of pairs){vo+=(o-mo)**2;vs+=(s-ms)**2;cov+=(o-mo)*(s-ms);se+=(o-s)**2;sumO+=o;sumS+=s;if(o>maxO){maxO=o;io=i;}if(s>maxS){maxS=s;is=i;}}
  const r=vo>0&&vs>0?cov/Math.sqrt(vo*vs):null;
  return {n,NSE:vo>1e-14?1-se/vo:null,KGE:r!==null&&mo>0?1-Math.sqrt((r-1)**2+(Math.sqrt(vs/vo)-1)**2+(ms/mo-1)**2):null,RMSE:Math.sqrt(se/n),PBIAS:sumO>0?100*(sumS-sumO)/sumO:null,peakError:maxO>0?100*(maxS-maxO)/maxO:null,peakLag:is-io};
}
export function evaluate(rows,q,config){
  const n=rows.length,w=config.warmup,split=config.split;
  return {calibration:metrics(rows.slice(w,split).map(r=>r.q),q.slice(w,split)),validation:metrics(rows.slice(split).map(r=>r.q),q.slice(split)),full:metrics(rows.slice(w).map(r=>r.q),q.slice(w)),periods:{warmup:w,split,n},biasConvention:'PBIAS=100×(模拟总量−观测总量)/观测总量；正值为高估',peakLagConvention:'正值为模拟峰晚于观测峰；按该评价期全局最大值计算'};
}
