/** Explicit hourly conceptual variants. Depths mm/hour; recession parameters
 * marked 日基准 are converted to a one-hour release/retention coefficient.
 * XAJ: three-layer tension storage + HF free-water separation (<=5mm runoff
 * segments), three sources, linear reservoirs and integer-hour lag.
 * HBV: rainfall-only soil/response/triangular-routing variant (no snow routine).
 * HYMOD: probability-distributed soil store + slow tank + three fast tanks.
 */
const p=(key,name,unit,min,max,value,log=false)=>({key,name,unit,min,max,value,log});
export const CONCEPTUAL={
 xaj:{id:'xaj',name:'新安江 XAJ',stepHours:1,description:'15参数小时三水源新安江；三层蒸散发、5mm分段水源划分、线性汇流及滞后',source:'Zhao, 1992；HF三水源公式，小时适配实现',initialNote:'三层土壤与自由水初始为各容量的50%；产流面积比例0.1；汇流蓄水为空。日基准KI/KG、CS/CI/CG换算为小时，L按整小时取整。',parameters:[p('K','PET折算系数','—',.5,1.5,1),p('B','蓄水容量曲线指数','—',.05,.8,.3),p('IM','不透水面积比例','比例',0,.2,.02),p('UM','上层蓄水容量','mm',5,50,20),p('LM','下层蓄水容量','mm',20,150,70),p('DM','深层蓄水容量','mm',20,200,80),p('C','深层蒸散发系数','—',.02,.3,.15),p('SM','自由水蓄水容量','mm',5,100,30),p('EX','自由水容量曲线指数','—',.5,2,1),p('KI','壤中流出流系数','日基准',.01,.45,.3),p('KG','地下水出流系数','日基准',.01,.45,.3),p('CS','河网退水系数','日基准',.01,.95,.3),p('L','纯滞后时间','小时',0,24,3),p('CI','壤中流退水系数','日基准',.1,.99,.7),p('CG','地下水退水系数','日基准',.7,.9995,.98)]},
 hbv:{id:'hbv',name:'HBV',stepHours:1,description:'10参数小时HBV降雨径流版；土壤、上下层响应与三角单位线；不含融雪',source:'HBV-light土壤与响应结构；Seibert & Vis, 2012，小时无融雪变体',initialNote:'初始土壤含水量为FC的50%，上下层响应水库与单位线为空。所有降雨按液态处理；不适合直接评价融雪主导流域。日出流比例换算为小时，PERC按1/24换算。',parameters:[p('FC','土壤最大蓄水量','mm',20,1000,250,true),p('BETA','土壤产流指数','—',.2,6,2),p('LP','蒸散发折减阈值','比例',.1,1,.7),p('K0','快速出流比例','日基准',.05,.95,.5),p('K1','中速出流比例','日基准',.005,.6,.12),p('K2','慢速出流比例','日基准',.0001,.15,.015,true),p('UZL','快速出流阈值','mm',0,100,20),p('PERC','向下层最大渗漏','mm/日',0,15,2),p('MAXBAS','三角单位线宽度','小时',1,72,12),p('PCORR','降雨修正系数','—',.7,1.3,1)]},
 hymod:{id:'hymod',name:'HYMOD',stepHours:1,description:'5参数小时HYMOD；分布式容量土壤库、一个慢速库与三个快速串联库',source:'Boyle, 2001；HYMOD PDM结构的小时适配实现',initialNote:'土壤与所有汇流蓄水初始为空。KS、KQ按日出流比例输入，内部换算为小时比例；不含融雪和水库调度。',parameters:[p('CMAX','最大土壤容量','mm',10,1500,300,true),p('BEXP','容量分布指数','—',.05,2,.8),p('ALPHA','快速流分配比例','比例',.01,.99,.6),p('KS','慢速库出流比例','日基准',.001,.3,.03,true),p('KQ','快速库出流比例','日基准',.1,.999,.8)]}
};
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const release=k=>1-(1-k)**(1/24);
export function validateConceptual(id,values){const spec=CONCEPTUAL[id];for(let j=0;j<values.length;j++){const v=values[j],p=spec.parameters[j];if(v<p.min||v>p.max)throw new Error(`${p.key}必须在${p.min}–${p.max}之间`);}if(id==='xaj'&&values[9]+values[10]>=1)throw new Error('新安江KI+KG必须小于1');}
export function simulateHymod(rows,par){const[cmax,bexp,alpha,ks,kq]=par,slowK=release(ks),fastK=release(kq),capacity=cmax/(bexp+1),out=new Float64Array(rows.length);let soil=0,slow=0,fast=[0,0,0];for(let i=0;i<rows.length;i++){let rain=rows[i].p;const ct=cmax*(1-Math.max(0,1-(bexp+1)*soil/cmax)**(1/(bexp+1))),excess1=Math.max(0,rain-cmax+ct);rain-=excess1;const next=capacity*(1-(1-Math.min(1,(ct+rain)/cmax))**(bexp+1)),excess2=Math.max(0,rain-(next-soil));soil=Math.max(0,next-Math.min(next,next/capacity*rows[i].e));const er=excess1+excess2;slow+=(1-alpha)*er;const qs=slowK*slow;slow-=qs;let inflow=alpha*er;for(let j=0;j<3;j++){fast[j]+=inflow;inflow=fastK*fast[j];fast[j]-=inflow;}out[i]=qs+inflow;}return out;}
export function triangularWeights(width){const cdf=t=>{const z=clamp(t/width,0,1);return z<=.5?2*z*z:1-2*(1-z)**2;};return Float64Array.from({length:Math.ceil(width)},(_,i)=>cdf(i+1)-cdf(i));}
export function simulateHbv(rows,par,initial={production:.5}){const[fc,beta,lp,k0,k1,k2,uzl,perc,width,pcorr]=par,a0=release(k0),a1=release(k1),a2=release(k2),uh=triangularWeights(width),queue=new Float64Array(uh.length),out=new Float64Array(rows.length);let soil=fc*initial.production,upper=0,lower=0;for(let i=0;i<rows.length;i++){const rain=rows[i].p*pcorr;let recharge=rain*(soil/fc)**beta;soil+=rain-recharge;if(soil>fc){recharge+=soil-fc;soil=fc;}soil-=Math.min(soil,rows[i].e*Math.min(1,soil/(lp*fc)));upper+=recharge;const per=Math.min(upper,perc/24);upper-=per;lower+=per;const q0=a0*Math.max(0,upper-uzl);upper-=q0;const q1=a1*upper;upper-=q1;const q2=a2*lower;lower-=q2;const total=q0+q1+q2;for(let k=0;k<queue.length;k++)queue[k]=(queue[k+1]||0)+uh[k]*total;out[i]=queue[0];}return out;}
export function simulateXaj(rows,par,initial={production:.5,routing:.5}){
 const[k,b,im,um,lm,dm,c,sm,ex,ki,kg,cs,lag,ci,cg]=par,wm=um+lm+dm,wmm=wm*(1+b),smm=sm*(1+ex),hourI=ci**(1/24),hourG=cg**(1/24),hourS=cs**(1/24),out=new Float64Array(rows.length),pending=new Float64Array(Math.max(1,Math.floor(lag)));
 let wu=um*initial.production,wl=lm*initial.production,wd=dm*initial.production,s=sm*initial.routing,fr=.1,storeI=0,storeG=0,storeRoute=0;
 for(let i=0;i<rows.length;i++){
  const rain=rows[i].p,pet=rows[i].e*k,eu=Math.min(pet,wu+rain);let el=0,ed=0;
  if(wu+rain<pet){const remain=pet-eu;el=wl>=c*lm?remain*wl/lm:Math.min(wl,c*remain);ed=Math.min(wd,Math.max(0,c*remain-el));}
  const net=rain-eu-el-ed,pe=Math.max(0,net),w=clamp(wu+wl+wd,0,wm-1e-5),a=wmm*(1-(1-w/wm)**(1/(1+b)));let runoff=0;
  if(pe>0)runoff=Math.max(0,pe-(wm-w)+(pe+a<wmm?wm*(1-(pe+a)/wmm)**(1+b):0));
  if(net>0){let add=Math.max(0,net-runoff),part=Math.min(um-wu,add);wu+=part;add-=part;part=Math.min(lm-wl,add);wl+=part;add-=part;wd=Math.min(dm,wd+add);}else{wu=Math.max(0,wu+rain-eu);wl=Math.max(0,wl-el);wd=Math.max(0,wd-ed);}
  const oldFr=fr;if(runoff>0)fr=clamp(runoff/pe,1e-12,1);const segments=Math.max(1,Math.ceil(runoff/5)),pseg=pe/segments,rseg=runoff/segments,totalRelease=1-(1-ki-kg)**(1/(24*segments)),kis=totalRelease*ki/(ki+kg),kgs=totalRelease*kg/(ki+kg);let rs=0,ri=0,rg=0;
  for(let n=0;n<segments;n++){if(runoff>0){s=Math.min(sm,s*(n===0?oldFr/fr:1));const au=smm*(1-(1-s/sm)**(1/(1+ex)));let surface=fr*(pseg-sm+s+(pseg+au<smm?sm*(1-(pseg+au)/smm)**(1+ex):0));surface=clamp(surface,0,rseg);s=Math.min(sm,s+(rseg-surface)/fr);rs+=surface;}ri+=kis*s*fr;rg+=kgs*s*fr;s*=1-kis-kgs;}
  storeI+=ri*(1-im);const qi=storeI*(1-hourI);storeI-=qi;storeG+=rg*(1-im);const qg=storeG*(1-hourG);storeG-=qg;const inflow=rs*(1-im)+pe*im+qi+qg;
  const delayed=pending[0];for(let j=0;j<pending.length-1;j++)pending[j]=pending[j+1];pending[pending.length-1]=inflow;
  storeRoute+=Math.floor(lag)===0?inflow:delayed;const qr=storeRoute*(1-hourS);storeRoute-=qr;out[i]=qr;
 }
 return out;
}
