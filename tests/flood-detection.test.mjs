import test from 'node:test';
import assert from 'node:assert/strict';
import {detectFloods,resolveDetectionSource,assertHumanSelection} from '../src/engine/flood-detection.js';
function fixture(){return Array.from({length:240},(_,i)=>({date:new Date(Date.UTC(2020,0,1,i)).toISOString(),p:(i>=40&&i<44)||(i>=140&&i<145)?4:0,e:.1,q:3+(i>=43&&i<=70?Math.max(0,20-Math.abs(i-50)):0)+(i>=144&&i<=175?Math.max(0,25-Math.abs(i-153)):0)}));}
test('candidate detection identifies separated hydrographs but never decides train/test',()=>{
 const rows=fixture(),before=JSON.stringify(rows),r=detectFloods({id:'source',name:'continuous',rows},{minRain:2,dryGap:24,tailHours:12,lookback:12,minRise:3});
 assert.equal(r.events.length,2);assert.equal(JSON.stringify(rows),before);
 for(const e of r.events){assert.equal(e.group,null);assert.equal(e.selectionConfirmed,false);assert.ok(e.detection.peakFlow>10);assert.ok(e.evalStart>0);assert.ok(e.rows.length>=30);assert.throws(()=>assertHumanSelection([e]),/确认/);}
 const a=r.events[0],b=r.events[1];assert.ok(a.rows[a.evalEnd-1].date<b.rows[b.evalStart].date);
 assert.doesNotThrow(()=>assertHumanSelection(r.events.map((e,i)=>({...e,group:i?'validation':'calibration',selectionConfirmed:true}))));
});
test('missing Q or missing hours cannot be silently filled to create floods',()=>{
 const rows=fixture();assert.throws(()=>detectFloods({id:'a',rows:rows.map(r=>({...r,q:null}))}),/流量/);
 rows[80].date=rows[79].date;assert.throws(()=>detectFloods({id:'a',rows}),/小时/);
});
test('multiple sources and existing event definitions require a deliberate source choice',()=>{
 const a={id:'a',name:'a',rows:fixture(),group:null,windowSource:''},b={...a,id:'b',name:'b'};
 assert.equal(resolveDetectionSource([a],'a'),a);assert.throws(()=>resolveDetectionSource([a,b]),/多个/);
 assert.throws(()=>resolveDetectionSource([{...a,group:'calibration'}]),/已分场/);
});
test('dry or constant flow is not fabricated into a flood and edge events are flagged',()=>{
 const rows=fixture();assert.equal(detectFloods({id:'a',rows:rows.map(r=>({...r,p:0,q:3}))}).events.length,0);
 const r=detectFloods({id:'a',rows:rows.slice(130,160)},{minRain:2,minRise:3,tailHours:6});assert.ok(r.events[0].detection.warnings.some(s=>s.includes('尾部')));
});
