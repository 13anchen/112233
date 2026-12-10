export function dataQuality(rows,expectedStep=1){
 const issues=[],seen=new Map(),stats={};const add=(row,field,severity,message)=>issues.push({row,field,severity,message});
 for(let i=0;i<rows.length;i++){
  const r=rows[i],t=Date.parse(r.date);if(!Number.isFinite(t))add(i,'date','error','时间无法解析');else{if(seen.has(t))add(i,'date','error',`与第${seen.get(t)+1}条时间重复`);seen.set(t,i);if(i){const before=Date.parse(rows[i-1].date),gap=(t-before)/3600000;if(Number.isFinite(before)&&gap!==expectedStep)add(i,'date','error',`与上一条相隔${gap}小时，应为${expectedStep}小时`);}}
  for(const key of ['p','e','q']){const v=r[key];if(key==='q'&&v===null){add(i,key,'warning','观测流量缺测；可模拟，评价时排除');continue;}if(!Number.isFinite(v))add(i,key,'error','缺失或非数值');else if(v<0)add(i,key,'error','不能为负值');}
 }
 for(const key of ['p','e','q']){const values=rows.map(r=>r[key]).filter(Number.isFinite),sorted=[...values].sort((a,b)=>a-b),n=values.length;stats[key]={valid:n,missing:rows.length-n,min:n?sorted[0]:null,max:n?sorted[n-1]:null,mean:n?values.reduce((s,v)=>s+v,0)/n:null,total:n?values.reduce((s,v)=>s+v,0):null};
  if(n>20){const q1=sorted[Math.floor((n-1)*.25)],q3=sorted[Math.floor((n-1)*.75)],iqr=q3-q1;if(iqr>0){const limit=q3+6*iqr;rows.forEach((r,i)=>{if(Number.isFinite(r[key])&&r[key]>limit)add(i,key,'notice','统计高值候选；洪水期间可能合理，请核对，不自动修改');});}}
 }
 return {issues,stats,errors:issues.filter(i=>i.severity==='error').length,warnings:issues.filter(i=>i.severity==='warning').length,candidates:issues.filter(i=>i.severity==='notice').length,stepHours:expectedStep};
}
export function applyDataEdits(dataset,edits){
 const changes=[],rows=dataset.rows.map((r,i)=>{const patch=edits[i];if(!patch)return r;const next={...r};for(const[field,value]of Object.entries(patch)){const parsed=field==='date'?value:field==='q'&&String(value).trim()===''?null:String(value).trim()===''?NaN:Number(value);if(parsed!==r[field]){next[field]=parsed;changes.push({row:i+1,field,before:r[field],after:parsed});}}return next;});
 return {...dataset,rows,revision:(dataset.revision||0)+1,edits:[...(dataset.edits||[]),...changes.map(c=>({...c,at:new Date().toISOString()}))]};
}
