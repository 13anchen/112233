import test from 'node:test';
import assert from 'node:assert/strict';
import {demoData} from '../src/engine/data.js';
import {defaults,defaultBounds,simulate} from '../src/engine/models.js';
import {checkEvents,evaluateEvents,summarizeEvents} from '../src/engine/events.js';
import {calibrateEvents} from '../src/engine/batch-optimizer.js';
import {tableToEvents,readEventFiles,assertSpatialAreaMatches} from '../src/engine/event-import.js';

function event(name,group,offset=0,length=96){
 const rows=demoData(1).rows.slice(0,length).map(r=>({...r,date:new Date(Date.parse(r.date)+offset*3600000).toISOString()}));
 const q=simulate('gr4h',rows,[450,.08,110,10],120);rows.forEach((r,i)=>r.q=q[i]);
 return {id:name,name,group,rows,evalStart:12,evalEnd:rows.length,windowSource:'test-defined'};
}
test('batch calibration uses one parameter vector and cannot see validation observations',async()=>{
 const events=[event('A','calibration'),event('B','calibration',1000,120),event('C','validation',2000)];
 const options={events,model:'gr4h',area:120,params:defaults('gr4h'),bounds:defaultBounds('gr4h'),generations:2,seed:17};
 const a=await calibrateEvents(options),changed=events.map(e=>e.group==='validation'?{...e,rows:e.rows.map(r=>({...r,q:r.q*100+500}))}:e);
 const b=await calibrateEvents({...options,events:changed});
 assert.deepEqual(a.params,b.params);assert.deepEqual(a.history,b.history);
 assert.notEqual(a.summary.validation.pooled.NSE,b.summary.validation.pooled.NSE);
 assert.equal(a.history.at(-1).score,a.summary.calibration.eventMean.NSE);
 assert.equal(a.evaluations,32*3);
 assert.deepEqual(a.events[1].q,simulate('gr4h',events[1].rows,a.params,120));
});
test('preheat overlap is allowed, evaluation overlap and duplicate identifiers are rejected',()=>{
 const a={...event('A','calibration'),evalStart:12,evalEnd:40};
 const b={...event('B','validation'),evalStart:50,evalEnd:80};
 assert.equal(checkEvents([a,b]).ok,true);assert.ok(checkEvents([a,b]).historyOverlap>0);
 assert.equal(checkEvents([a,{...b,evalStart:30}]).ok,false);
 assert.ok(checkEvents([a,{...b,name:'A'}]).errors.some(x=>x.includes('编号重复')));
});
test('event metrics exclude preheat and tail and group summary never invents cross-event peak lag',()=>{
 const e=event('A','calibration'),v=event('B','validation',2000);
 e.evalEnd=70;
 const a=evaluateEvents([e,v],'gr4h',defaults('gr4h'),120);
 assert.equal(a.events[0].metrics.n,58);
 const b=evaluateEvents([{...e,rows:e.rows.map((r,i)=>i<12||i>=70?{...r,q:99999}:r)},v],'gr4h',defaults('gr4h'),120);
 assert.deepEqual(a.events[0].metrics,b.events[0].metrics);
 assert.equal(a.summary.calibration.pooled.peakLag,null);
 assert.equal(a.summary.calibration.eventMean.NSE,a.events[0].metrics.NSE);
});
test('batch table parser groups records and aligns inclusive preset end time',()=>{
 const raw=demoData(1).rows.slice(0,35).map(r=>({date:r.date,P:r.p,PET:r.e,Q:r.q,event_id:'A'}));
 const parsed=tableToEvents(raw,{name:'combined.csv',group:'calibration',windows:{A:{start:raw[5].date,end:raw[25].date,source:'provided'}}});
 assert.equal(parsed.events.length,1);assert.equal(parsed.events[0].evalStart,5);assert.equal(parsed.events[0].evalEnd,26);
 assert.equal(parsed.events[0].rows[0].date,raw[0].date);
});
test('distributed meteorology uses area weights and preserves zero and missing Q',()=>{
 const raw=demoData(1).rows.slice(0,35).map((r,i)=>({时间:r.date,'P|subbasin_0':0,'P|subbasin_1':4,'ET|subbasin_0':.1,'ET|subbasin_1':.2,'Q|GUSHAN':i===2?-1:i===3?0:i+1}));
 const parsed=tableToEvents(raw,{name:'20200101.xlsx',group:'calibration',areaWeights:{subbasin_0:.25,subbasin_1:.75}});
 assert.equal(parsed.events[0].rows[0].p,3);assert.ok(Math.abs(parsed.events[0].rows[0].e-.175)<1e-14);
 assert.equal(parsed.events[0].rows[2].q,null);assert.equal(parsed.events[0].rows[3].q,0);assert.equal(parsed.warnings.length,1);
 assert.throws(()=>tableToEvents(raw,{name:'raw.xlsx',group:'calibration'}),/缺少面积/);
});
test('Excel numeric dates retain local clock hours and align preset windows',async()=>{
 const XLSX=await import('xlsx'),book=XLSX.utils.book_new();
 const rows=[['date','P','PET','Q','event_id'],...Array.from({length:35},(_,i)=>[45000+i/24,1,.1,i+1,'A'])];
 const sheet=XLSX.utils.aoa_to_sheet(rows);
 for(let i=2;i<=36;i++)sheet[`A${i}`].z='yyyy-mm-dd hh:mm:ss';
 XLSX.utils.book_append_sheet(book,sheet,'率定小时数据');
 const bytes=XLSX.write(book,{type:'array',bookType:'xlsx'});
 const parsed=await readEventFiles([new File([bytes],'events.xlsx')]);
 assert.equal(parsed.events[0].rows[0].date,'2023-03-15T00:00:00.000Z');
 assert.equal(parsed.events[0].rows[19].date,'2023-03-15T19:00:00.000Z');
 assert.equal(parsed.events[0].group,'calibration');
});
test('confirmed spatial and event areas reject mismatches but tolerate source rounding',()=>{
 const basin={kind:'npz',confirmedAt:'2026-12-08',values:{area:316.6132071148854}};
 assert.doesNotThrow(()=>assertSpatialAreaMatches(basin,316.613206));
 assert.throws(()=>assertSpatialAreaMatches(basin,100),/相差超过1%/);
 assert.doesNotThrow(()=>assertSpatialAreaMatches({...basin,confirmedAt:null},100));
});
