import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createMLJobs} from '../server/ml-jobs.mjs';
import {MODELS,defaults,validateParameters,simulate} from '../src/engine/models.js';
import {trainingKey,predictionResult} from '../src/engine/ml-results.js';
import {resultDetails} from '../src/engine/agent-evidence.js';
test('ML catalogue validates hyperparameters and refuses untrained equation simulation',()=>{
 for(const id of ['lstm','cnn','xgboost','svr']){assert.equal(MODELS[id].family,'ml');validateParameters(id,defaults(id));assert.throws(()=>validateParameters(id,[0]));assert.throws(()=>simulate(id,[],defaults(id),100),/训练/);}
});
test('ML artifact matching changes with data, features and training settings',()=>{
 const events=fixture(),c={model:'svr',area:100,seed:42,mlWindowMode:'manual'},p=defaults('svr'),key=trainingKey(events,c,p);
 assert.notEqual(trainingKey(events,{...c,mlIncludeQ:true},p),key);assert.notEqual(trainingKey(events,c,[6,...p.slice(1)]),key);
 events[0].rows[0].p+=1;assert.notEqual(trainingKey(events,c,p),key);
});
test('real Python job predicts, saves, isolates artifacts, and reloads SVR',async()=>{
 const storage=await fs.mkdtemp(path.join(os.tmpdir(),'hydrolab-ml-')),ml=createMLJobs({storage});
 const wait=async id=>{for(let i=0;i<180;i++){const j=ml.get('owner',id);if(j.status==='done')return j.result;if(j.status==='error')throw new Error(j.error);await new Promise(r=>setTimeout(r,100));}throw new Error('timeout');};
 try{
  const events=fixture(),{id}=await ml.start('owner',{action:'train',model:'svr',settings:{lookback:6,C:10,epsilon:.1,gamma:.02},events,windowMode:'manual',includeQ:true,artifactDir:'C:/never-accept-browser-path'});
  assert.throws(()=>ml.get('another',id),/不存在/);const result=await wait(id);assert.equal(result.metadata.trainingSamples,120);assert.equal(result.metadata.validationUsedForFit,false);
  assert.ok((await ml.artifact('owner',result.artifactId)).length>0);await assert.rejects(ml.artifact('another',result.artifactId),/不存在/);await assert.rejects(ml.artifact('owner','../'),/无效/);
  const next=await ml.start('owner',{action:'predict',model:'svr',artifactId:result.artifactId,events});const again=await wait(next.id);assert.deepEqual(again.predictions,result.predictions);
  const evaluated=predictionResult(events,result);assert.equal(evaluated.summary.validation.validPairs,120);assert.equal(evaluated.events[0].q[0],null);
  const evidence=resultDetails({result:{...evaluated,params:[6,10,.1,.02]},event:events[0].name,start:events[0].rows[0].date});assert.ok(evidence.events[0].largestErrors.every(x=>x.Qsim!==null));
  const cancelled=await ml.start('owner',{action:'train',model:'lstm',settings:{lookback:6,epochs:200,hidden_size:32,learning_rate:.001},events,windowMode:'manual'});
  assert.throws(()=>ml.cancel('another',cancelled.id),/不存在/);ml.cancel('owner',cancelled.id);assert.equal(ml.get('owner',cancelled.id).status,'cancelled');assert.equal(ml.get('owner',cancelled.id).result,null);
 }finally{ml.close();const resolved=path.resolve(storage);assert.ok(resolved.startsWith(path.resolve(os.tmpdir())+path.sep)&&path.basename(resolved).startsWith('hydrolab-ml-'));await fs.rm(resolved,{recursive:true,force:true});}
});
function fixture(){return ['calibration','validation'].map((group,j)=>{const p=Array.from({length:180},(_,i)=>i%17<4?(i%4+1):0),start=Date.UTC(2020+j,0,1);return {id:group,name:group,group,evalStart:40,evalEnd:160,rows:p.map((v,i)=>({date:new Date(start+i*3600000).toISOString(),p:v,e:.1,q:5+(p[i-3]||0)*.6+(p[i-5]||0)*.3}))};});}
