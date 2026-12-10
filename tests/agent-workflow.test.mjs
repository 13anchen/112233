import test from 'node:test';
import assert from 'node:assert/strict';
import {selectImport,userArea,analysisOnly} from '../src/engine/agent-import.js';
import {resultDetails} from '../src/engine/agent-evidence.js';
const rows=Array.from({length:48},(_,i)=>({date:new Date(Date.UTC(2020,0,1,i)).toISOString(),p:i===10?8:0,e:.1,q:i===15?10:2}));
const scan={spatial:[],loaded:{area:null,events:[{id:'A',name:'A',source:'a.csv',rows,evalStart:0,evalEnd:48}]}};
const basin={values:{area:120},provenance:{area:'示例默认值'}};
test('import never silently applies default area, ambiguous basins, or guessed groups',()=>{
 assert.throws(()=>selectImport(scan,{mode:'continuous'},basin),/面积/);
 const source={...scan,spatial:[{path:'a.npz',bundle:{kind:'npz',records:[{values:{area:200}}]}},{path:'b.npz',bundle:{kind:'npz',records:[{values:{area:300}}]}}]};
 assert.throws(()=>selectImport(source,{mode:'events'},basin),/多个空间/);
 const applied=selectImport(source,{mode:'events',spatialSource:'a.npz'},basin);assert.equal(applied.basin.values.area,200);assert.equal(applied.quality.ok,false);assert.ok(applied.quality.errors.some(e=>e.includes('未指定率定')));
});
test('continuous simulation can omit observed Q, but cannot stitch multiple sources',()=>{
 const source={...scan,loaded:{area:100,events:[{...scan.loaded.events[0],rows:rows.map(r=>({...r,q:null}))}]}};
 const applied=selectImport(source,{mode:'continuous'},basin);assert.equal(applied.dataset.rows[0].q,null);assert.equal(applied.quality.ok,true);
 assert.throws(()=>selectImport({...source,loaded:{...source.loaded,events:[...source.loaded.events,source.loaded.events[0]]}},{mode:'continuous'},basin),/多个时序/);
});
test('area units are explicit and result questions cannot authorize recalibration',()=>{
 assert.equal(userArea('流域面积 316.6 km²',316.6),true);assert.equal(userArea('面积 316.6 m²',316.6),false);assert.equal(userArea('面积 316.6',316.6),false);
 for(const q of ['为什么用HBV模拟洪峰偏低','重新率定后为什么仍然偏高','分析当前结果','解释当前洪峰延迟'])assert.equal(analysisOnly(q),true,q);
 for(const q of ['请重新模拟并分析为什么偏高','用HBV模拟，并分析结果','模拟2020-01-01并分析'])assert.equal(analysisOnly(q),false,q);
});
test('followup evidence locates actual peaks and signed errors without changing results',()=>{
 const q=rows.map(r=>r.q*1.5),result={events:[{...scan.loaded.events[0],q,group:'calibration'}],params:[1,2]};
 const before=JSON.stringify(result),e=resultDetails({result,event:'A',start:'2020-01-01',end:'2020-01-01'});
 assert.equal(e.events[0].hours,24);assert.equal(e.events[0].observedPeak.value,10);assert.equal(e.events[0].simulatedPeak.value,15);assert.equal(e.events[0].rainTotal,8);assert.ok(e.events[0].metrics.PBIAS>0);assert.equal(JSON.stringify(result),before);
 assert.throws(()=>resultDetails({result,event:'missing'}),/未找到/);assert.throws(()=>resultDetails({}),/尚无/);
});
