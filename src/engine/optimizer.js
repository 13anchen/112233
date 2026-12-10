import { MODELS,simulate,validateParameters } from './models.js';
import { evaluate } from './metrics.js';
export function rng(seed=42){let a=seed>>>0;return()=>{a+=0x6D2B79F5;let t=Math.imul(a^a>>>15,1|a);t^=t+Math.imul(t^t>>>7,61|t);return((t^t>>>14)>>>0)/4294967296;};}
export async function differentialEvolution({model,params,bounds,objective='NSE',generations=60,seed=42,objectiveValue},onProgress=()=>{},cancelled=()=>false){
  const spec=MODELS[model];if(!spec)throw new Error('未知模型');
  const dim=spec.parameters.length;if(bounds.length!==dim||bounds.some(b=>b.length!==2||!b.every(Number.isFinite)||b[0]>=b[1]))throw new Error('每个参数的搜索下限必须小于上限');
  validateParameters(model,bounds.map(b=>b[0]));validateParameters(model,bounds.map(b=>b[1]));
  if(!['NSE','KGE','RMSE'].includes(objective))throw new Error('不支持的目标函数');
  if(!Number.isInteger(generations)||generations<1||generations>300)throw new Error('率定代数必须为1–300');
  if(!Number.isInteger(seed))throw new Error('随机种子必须为整数');
  const random=rng(seed),popSize=Math.max(20,dim*8);let evaluations=0;
  const decode=u=>u.map((v,j)=>{const[a,b]=bounds[j];return spec.parameters[j].log&&a>0?Math.exp(Math.log(a)+v*Math.log(b/a)):a+v*(b-a);});
  const encode=p=>p.map((v,j)=>{const[a,b]=bounds[j];return Math.max(0,Math.min(1,spec.parameters[j].log&&a>0?Math.log(v/a)/Math.log(b/a):(v-a)/(b-a)));});
  function score(u){evaluations++;try{const v=objectiveValue(decode(u));return Number.isFinite(v)?objective==='RMSE'?v:-v:1e100;}catch{return 1e100;}}
  const population=Array.from({length:popSize},(_,i)=>i===0?encode(params):Array.from({length:dim},random));
  const scores=population.map(score);let best=scores.indexOf(Math.min(...scores)),history=[{generation:0,score:objective==='RMSE'?scores[best]:-scores[best],evaluations}];
  if(scores[best]>=1e99)throw new Error('目标函数无法计算：请检查观测变异性、参数边界和输入单位');
  for(let gen=1;gen<=generations;gen++){
    if(cancelled())throw new Error('率定已取消');
    for(let i=0;i<popSize;i++){
      let a,b,c;do{a=Math.floor(random()*popSize);}while(a===i);do{b=Math.floor(random()*popSize);}while(b===i||b===a);do{c=Math.floor(random()*popSize);}while(c===i||c===a||c===b);
      const forced=Math.floor(random()*dim),trial=population[i].map((v,j)=>j===forced||random()<0.85?Math.max(0,Math.min(1,population[a][j]+0.7*(population[b][j]-population[c][j]))):v),value=score(trial);
      if(value<scores[i]){population[i]=trial;scores[i]=value;if(value<scores[best])best=i;}
    }
    history.push({generation:gen,score:objective==='RMSE'?scores[best]:-scores[best],evaluations});
    onProgress({generation:gen,generations,evaluations,bestScore:history.at(-1).score,params:decode(population[best]),history});
    await new Promise(resolve=>setTimeout(resolve,0));
  }
  return {params:decode(population[best]),history,evaluations,algorithm:'DE/rand/1/bin',objective,seed,generations};
}
export async function calibrate(options,onProgress=()=>{},cancelled=()=>false){
 const {model,rows,params,bounds,area,warmup,split,objective='NSE'}=options;
 if(!Number.isInteger(warmup)||!Number.isInteger(split)||warmup<0||split<=warmup+9||split>=rows.length-9)throw new Error('率定期和验证期各至少保留10个时段，划分索引必须为整数');
 if(rows.slice(warmup,split).filter(r=>Number.isFinite(r.q)).length<10)throw new Error('自动率定至少需要10个有效观测值');
 const optimized=await differentialEvolution({...options,objectiveValue:p=>{const q=simulate(model,rows,p,area);return evaluate(rows,q,{warmup,split}).calibration[objective];}},onProgress,cancelled);
 const q=simulate(model,rows,optimized.params,area);
 return {...optimized,q,metrics:evaluate(rows,q,{warmup,split})};
}
