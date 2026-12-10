import test from 'node:test';
import assert from 'node:assert/strict';
import {simulatePeriod} from '../src/engine/period-simulation.js';
import {simulate,defaults} from '../src/engine/models.js';
const rows=Array.from({length:96},(_,i)=>({date:new Date(Date.UTC(2020,0,1,i)).toISOString(),p:i%8===0?8:0,e:.1,q:i+1}));
const base={events:[{id:'A',name:'A',rows}],model:'gr4h',params:defaults('gr4h'),area:120,start:rows[40].date,end:rows[60].date};
test('period simulation retains inclusive end and source preheat without evaluating preheat',()=>{
 const r=simulatePeriod(base);assert.equal(r.rows.length,21);assert.equal(r.preheatHours,40);assert.equal(r.metrics.n,21);assert.equal(r.rows[0].date,rows[40].date);assert.equal(r.rows.at(-1).date,rows[60].date);
 assert.deepEqual(r.q,Array.from(simulate('gr4h',rows.slice(0,61),base.params,120)).slice(40));
});
test('period request rejects out of range, reversed time and a gap rather than interpolating',()=>{
 assert.throws(()=>simulatePeriod({...base,start:'2019-01-01T00:00:00Z'}),/范围|覆盖/);
 assert.throws(()=>simulatePeriod({...base,end:rows[20].date}),/起止/);
 assert.throws(()=>simulatePeriod({...base,start:'2020-02-30'}),/日期无效/);
 assert.throws(()=>simulatePeriod({...base,events:[{id:'A',name:'A',rows:rows.filter((_,i)=>i!==50)}]}),/缺|连续|小时/);
});
test('overlapping sources require an explicit source selector',()=>{
 const events=[...base.events,{id:'B',name:'B',rows:rows.map(r=>({...r,p:2}))}];
 assert.throws(()=>simulatePeriod({...base,events}),/多个|来源/);
 assert.equal(simulatePeriod({...base,events,source:'A'}).source,'A');
});
test('synthetic default series cannot be mistaken for imported observations',()=>{
 assert.throws(()=>simulatePeriod({...base,events:[],dataset:{name:'demo',synthetic:true,rows}}),/导入|覆盖/);
 const r=simulatePeriod({...base,events:[],dataset:{name:'import',synthetic:false,rows},start:'2020-01-02',end:'2020-01-03'});assert.equal(r.rows.length,48);
});
test('flow converted from depth must be reimported if the basin area changes',()=>{
 assert.throws(()=>simulatePeriod({...base,events:[],dataset:{name:'depth converted',synthetic:false,rows,stepHours:1,qUnit:'mm',convertedAtArea:60}}),/面积|换算/);
});
