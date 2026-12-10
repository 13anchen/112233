/** GR-family numerical implementation following airGR's public Fortran equations.
 * References and upstream notices: reference/airGR and THIRD_PARTY_NOTICES.md.
 * One continuous pass retains stores AND unit-hydrograph queues across warm-up,
 * calibration and validation. Inputs/outputs are interval depths in millimetres.
 */
import {CONCEPTUAL,validateConceptual,simulateXaj,simulateHbv,simulateHymod} from './conceptual.js';
import {ML_MODELS,mlSettings,isML} from './ml-models.js';
const dailyParameters = [
  {key:'X1',name:'产流水库容量',unit:'mm',min:20,max:1500,value:350,log:true},
  {key:'X2',name:'地下水交换系数',unit:'mm/步',min:-5,max:5,value:0.5},
  {key:'X3',name:'汇流水库容量',unit:'mm',min:5,max:600,value:90,log:true},
  {key:'X4',name:'单位线时间参数',unit:'天',min:0.5,max:10,value:2.5,log:true},
];
export const MODELS = {
  ...CONCEPTUAL,
  ...ML_MODELS,
  gr4j:{id:'gr4j',name:'GR4J',description:'四参数日尺度集总式降雨径流模型',stepHours:24,source:'airGR · Perrin et al., 2003',parameters:dailyParameters},
  gr5j:{id:'gr5j',name:'GR5J',description:'五参数日尺度模型，增加地下水交换阈值',stepHours:24,source:'airGR · Le Moine, 2008',parameters:[...dailyParameters,{key:'X5',name:'地下水交换阈值',unit:'—',min:-1,max:1,value:0.2}]},
  gr4h:{id:'gr4h',name:'GR4H',description:'四参数小时尺度模型，采用小时单位线和渗漏公式',stepHours:1,source:'airGR · Mathevet, 2005',parameters:dailyParameters.map(p=>({...p,...(p.key==='X4'?{unit:'小时',min:0.5,max:48,value:8}:{}),...(p.key==='X2'?{min:-2,max:2,value:0.05}:{})}))},
};
export const defaults = id => MODELS[id].parameters.map(p=>p.value);
export const defaultBounds = id => MODELS[id].parameters.map(p=>[p.min,p.max]);
export function validateParameters(id,params){
  const model=MODELS[id];if(!model)throw new Error('未知水文模型');
  if(!Array.isArray(params)||params.length!==model.parameters.length||params.some(p=>!Number.isFinite(p)))throw new Error('模型参数数量或数值无效');
  if(isML(id)){mlSettings(id,params);return;}
  if(CONCEPTUAL[id]){validateConceptual(id,params);return;}
  if(params[0]<=0||params[2]<=0||params[3]<0.5||params[3]>(id==='gr4h'?480:20))throw new Error('X1、X3必须大于0，X4超出数值实现允许的范围');
  if(Math.abs(params[1])>100||params[0]>10000||params[2]>10000||(id==='gr5j'&&Math.abs(params[4])>5))throw new Error('参数超出安全计算范围');
}
function curve(t,c,d,two){
  if(t<=0)return 0;if(!two)return t<c?(t/c)**d:1;
  if(t<c)return 0.5*(t/c)**d;if(t<2*c)return 1-0.5*(2-t/c)**d;return 1;
}
function ordinates(c,d,two){return Float64Array.from({length:Math.ceil(c*(two?2:1))},(_,i)=>curve(i+1,c,d,two)-curve(i,c,d,two));}
export function simulateDepth(id,rows,params,initial){
  if(isML(id))throw new Error('机器学习模型须先训练，并通过已训练模型的预测接口运行，不能按集总式参数方程计算');
  validateParameters(id,params);
  if(id==='xaj')return simulateXaj(rows,params,initial??{production:.5,routing:.5});
  if(id==='hbv')return simulateHbv(rows,params,initial??{production:.5});
  if(id==='hymod')return simulateHymod(rows,params);
  initial??={production:.6,routing:.3};
  const [x1,x2,x3,x4,x5]=params,hourly=id==='gr4h',five=id==='gr5j';
  const d=hourly?1.25:2.5,percolationScale=hourly?5.25:2.25;
  const u1=ordinates(x4,d,false),u2=ordinates(x4,d,true),a1=new Float64Array(u1.length),a2=new Float64Array(u2.length);
  let s=x1*initial.production,r=x3*initial.routing;
  const out=new Float64Array(rows.length);
  for(let i=0;i<rows.length;i++){
    const {p,e}=rows[i];let pr=0;
    if(p>e){const pn=p-e,th=Math.tanh(Math.min(pn/x1,13)),sr=s/x1,ps=x1*(1-sr*sr)*th/(1+sr*th);s+=ps;pr=pn-ps;}
    else{const en=e-p,th=Math.tanh(Math.min(en/x1,13)),sr=s/x1,es=s*(2-sr)*th/(1+(1-sr)*th);s-=es;}
    s=Math.max(0,s);const perc=s*(1-(1+(s/(percolationScale*x1))**4)**(-0.25));s-=perc;pr+=perc;
    let q9=0,q1=0;
    if(!five){for(let j=0;j<a1.length;j++)a1[j]=(a1[j+1]??0)+u1[j]*pr*0.9;q9=a1[0];}
    for(let j=0;j<a2.length;j++)a2[j]=(a2[j+1]??0)+u2[j]*pr*(five?1:0.1);
    q1=five?a2[0]*0.1:a2[0];if(five)q9=a2[0]*0.9;
    const exchange=five?x2*(r/x3-x5):x2*(r/x3)**3.5;
    r=Math.max(0,r+q9+exchange);const qr=r*(1-(1+(r/x3)**4)**(-0.25));r-=qr;
    out[i]=qr+Math.max(0,q1+exchange);
    if(!Number.isFinite(out[i]))throw new Error('模型数值不稳定，请检查参数和输入单位');
  }
  return out;
}
export const depthToFlow=(depth,area,stepHours)=>depth*area/(3.6*stepHours);
export function simulate(id,rows,params,area){if(!Number.isFinite(area)||area<=0)throw new Error('流域面积必须大于0');return Array.from(simulateDepth(id,rows,params),q=>depthToFlow(q,area,MODELS[id].stepHours));}
