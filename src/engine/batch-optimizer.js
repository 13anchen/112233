import { defaults, simulate } from './models.js';
import { metrics } from './metrics.js';
import { checkEvents, evaluateEvents } from './events.js';
import { differentialEvolution } from './optimizer.js';

export async function calibrateEvents(options,onProgress=()=>{},cancelled=()=>false){
 const {events,model,area,objective='NSE'}=options;
 const quality=checkEvents(events,{objective});
 if(!quality.ok)throw new Error(quality.errors.join('；'));
 const calibration=events.filter(e=>e.group==='calibration');
 function objectiveValue(params){
  let sum=0;
  for(const e of calibration){
   const q=simulate(model,e.rows,params,area);
   const value=metrics(e.rows.slice(e.evalStart,e.evalEnd).map(r=>r.q),q.slice(e.evalStart,e.evalEnd))[objective];
   if(!Number.isFinite(value))return NaN;
   sum+=value;
  }
  return sum/calibration.length;
 }
 const optimized=await differentialEvolution({...options,params:options.params||defaults(model),objectiveValue},onProgress,cancelled);
 return {...optimized,...evaluateEvents(events,model,optimized.params,area),objectiveWeighting:'event-equal',dataKind:'flood-events'};
}
