import test from 'node:test';
import assert from 'node:assert/strict';
import {compatibleTrials,reportComparison,multiReportMarkdown} from '../src/engine/multi-report.js';
const group=(NSE,RMSE,PBIAS)=>({events:2,validPairs:30,eventMean:{NSE,KGE:NSE-.1,RMSE,PBIAS}});
const initial={calibration:group(.2,10,-30),validation:group(.1,12,20)};
const current={calibration:group(.7,4,-10),validation:group(.5,8,25)};
const result={completedAt:'2026-12-08T14:00:00Z',summary:current,baseline:{params:[1,2,3,4],summary:initial}};
const config={model:'gr4h',area:316.6};
test('comparison preserves signed deltas and distinguishes absolute water bias',()=>{
 const c=reportComparison({choice:'initial',result,trials:[],fingerprint:'f1',config});
 assert.ok(Math.abs(c.deltas.calibration.NSE-.5)<1e-12);
 assert.equal(c.deltas.calibration.RMSE,-6);
 assert.equal(c.deltas.calibration.PBIAS,20);
 assert.equal(c.deltas.calibration.absolutePBIAS,-20);
 assert.equal(c.deltas.validation.absolutePBIAS,5);
 assert.deepEqual(c.baseline.metrics,initial);
});
test('historical comparisons require identical dataset, model and area, excluding this run',()=>{
 const t={created:'2026-12-01T12:00:00Z',dataFingerprint:'f1',config,summary:initial,params:[1,2,3,4]};
 const trials=[t,{...t,created:result.completedAt},{...t,config:{...config,area:100}},{...t,dataFingerprint:'other'},{...t,config:{...config,model:'hbv'}}];
 assert.equal(compatibleTrials(trials,result,'f1',config).length,1);
 assert.ok(reportComparison({choice:'trial:'+t.created,result,trials,fingerprint:'f1',config}));
 assert.equal(reportComparison({choice:'trial:'+t.created,result,trials,fingerprint:'other-data',config}),null);
});
test('missing baseline cannot become a fabricated comparison',()=>{
 assert.equal(reportComparison({choice:'initial',result:{summary:current},trials:[],fingerprint:'f',config}),null);
 assert.equal(reportComparison({choice:'none',result,trials:[],fingerprint:'f',config}),null);
});
test('report export distinguishes deterministic evidence from actual LLM content',()=>{
 const e={basin:{name:'Example'},model:{id:'gr4h',parameters:[{key:'X1',meaning:'capacity',unit:'mm',value:300}]},metrics:current,dataFingerprint:'f',analysisRequest:{focus:'比较率定与验证'},limits:['历史模拟']};
 const text=multiReportMarkdown(e,null);assert.match(text,/尚未收到大语言模型报告/);assert.match(text,/Example/);assert.match(text,/X1/);
 const completed=multiReportMarkdown(e,{content:'Actual provider text',model:'DeepSeek',generatedAt:'2026-12-08'});assert.match(completed,/Actual provider text/);assert.doesNotMatch(completed,/尚未收到大语言模型报告/);
});
