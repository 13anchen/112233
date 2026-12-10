import { calibrate } from './optimizer.js';
import { calibrateEvents } from './batch-optimizer.js';
self.onmessage=async({data})=>{try{const result=await(data.events?calibrateEvents:calibrate)(data,p=>self.postMessage({type:'progress',...p}));self.postMessage({type:'result',result});}catch(e){self.postMessage({type:'error',error:e.message});}};
