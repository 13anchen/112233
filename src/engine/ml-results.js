import {metrics} from './metrics.js';
import {summarizeEvents,eventFingerprint} from './events.js';
import {isML} from './ml-models.js';
export function predictionResult(events,response){
 const predicted=new Map(response.predictions.map(p=>[p.id,p]));
 const evaluated=events.map(e=>{const p=predicted.get(e.id);if(!p||p.q.length!==e.rows.length)throw new Error('模型预测与输入长度不一致');const q=p.q;if(q.some(n=>n!==null&&!Number.isFinite(n)))throw new Error('模型返回无效预测');return {...e,q,metrics:metrics(e.rows.slice(e.evalStart,e.evalEnd).map(r=>r.q),q.slice(e.evalStart,e.evalEnd)),missingPredictions:p.missingPredictions};});
 return {events:evaluated,summary:summarizeEvents(evaluated),metadata:response.metadata,artifactId:response.artifactId,history:response.metadata.history,algorithm:response.metadata.engine};
}
export const trainingKey=(events,config,params)=>JSON.stringify({fingerprint:eventFingerprint(events),model:config.model,area:config.area,params,includeQ:isML(config.model)||!!config.mlIncludeQ,windowMode:isML(config.model)?'manual':config.mlWindowMode||'auto',seed:config.seed});
