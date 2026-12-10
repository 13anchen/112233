import test from 'node:test';
import assert from 'node:assert/strict';
import {zipSync,strToU8} from 'fflate';
import {scanFolder,mergeFolderFiles} from '../src/engine/folder-import.js';
const file=(name,text='')=>new File([text],name);
const rows=start=>'date,P,PET,Q\n'+Array.from({length:35},(_,i)=>`${new Date(Date.parse(start)+i*3600000).toISOString()},1,.1,${i+1}`).join('\n');
test('folder retains paths, infers groups and lists unknown files without opening them',async()=>{
 const r=await scanFolder([file('calibration/A.csv',rows('2020-01-01')),file('validation/B.csv',rows('2021-01-01')),file('notes.txt','private text')]);
 assert.equal(r.loaded.events.length,2);assert.equal(r.quality.ok,true);assert.equal(r.inventory.find(f=>f.path==='notes.txt').kind,'other');assert.equal(r.spatial.length,0);
});
test('incomplete shape groups report exact companions and supplementation matches unique missing path',async()=>{
 const files=[file('basin/a.shp'),file('other/b.dbf')];
 const r=await scanFolder(files);assert.ok(r.issues.some(i=>i.includes('basin/a.dbf')));assert.ok(r.issues.some(i=>i.includes('basin/a.prj')));
 const merged=mergeFolderFiles(files,[file('a.prj','EPSG:4326')],r.missingPaths);
 assert.ok(merged.some(f=>f.name==='basin/a.prj'));assert.equal(merged.length,3);
});
test('bad csv does not discard valid events and missing manifest files are explicit',async()=>{
 const manifest={schema:'hydrolab-events-v1',area_km2:120,events:[{file:'calibration/A.csv',group:'calibration'},{file:'validation/missing.csv',group:'validation'}],windows:{A:{start:'2020-01-01T05:00:00',end:'2020-01-02T05:00:00'}}};
 const r=await scanFolder([file('project/hydrolab-events.json',JSON.stringify(manifest)),file('project/calibration/A.csv',rows('2020-01-01')),file('broken.csv','date,P,Q\n2020-01-01,1,2')]);
 assert.equal(r.loaded.events.length,1);assert.equal(r.loaded.events[0].evalStart,5);assert.equal(r.loaded.events[0].evalEnd,30);assert.ok(r.issues.some(i=>i.includes('missing.csv')));assert.ok(r.issues.some(i=>i.includes('broken.csv')));
});
test('ZIP preserves all file inventory and detects shape and events together',async()=>{
 const z=zipSync({'p/calibration/A.csv':strToU8(rows('2020-01-01')),'p/a.shp':new Uint8Array(),'p/readme.txt':strToU8('note')});
 const r=await scanFolder([new File([z],'bundle.zip')]);assert.equal(r.loaded.events.length,1);assert.ok(r.inventory.some(f=>f.path.endsWith('readme.txt')));assert.ok(r.issues.some(i=>i.includes('a.prj')));
});
test('ambiguous supplements never replace a companion in an arbitrary basin',()=>{
 const m=mergeFolderFiles([file('a/x.shp'),file('b/x.shp')],[file('x.prj')],['a/x.prj','b/x.prj']);
 assert.ok(m.some(f=>f.name==='x.prj'));assert.ok(!m.some(f=>f.name==='a/x.prj'));
});
test('adding a missing event reruns checks without duplicating the existing event',async()=>{
 const manifest={schema:'hydrolab-events-v1',events:[{file:'A.csv',group:'calibration'},{file:'B.csv',group:'validation'}]};
 const a=await scanFolder([file('project/hydrolab-events.json',JSON.stringify(manifest)),file('project/A.csv',rows('2020-01-01'))]);
 assert.equal(a.quality.ok,false);
 const b=await scanFolder(mergeFolderFiles(a.files,[file('B.csv',rows('2021-01-01'))],a.missingPaths));
 assert.equal(b.quality.ok,true);assert.equal(b.loaded.events.length,2);assert.equal(b.missingPaths.length,0);
});
test('damaged spatial file cannot prevent identification of valid tables',async()=>{
 const r=await scanFolder([file('bad.npz','invalid'),file('calibration/A.csv',rows('2020-01-01'))]);
 assert.equal(r.loaded.events.length,1);assert.equal(r.spatial.length,0);assert.ok(r.issues.some(s=>s.includes('bad.npz')));
});
test('missing observations are named explicitly rather than inventing Q',async()=>{
 const r=await scanFolder([file('calibration/A.csv',rows('2020-01-01').split('\n').map((l,i)=>i?l.slice(0,l.lastIndexOf(',')):l.slice(0,-2)).join('\n'))]);
 assert.ok(r.issues.some(s=>s.includes('Q 观测流量')));assert.ok(r.loaded.events[0].rows.every(r=>r.q===null));assert.equal(r.quality.ok,false);
});
test('large folders and large unrelated files are inventoried without reading their content',async()=>{
 const large={name:'raw-video.bin',size:5*1024**3,arrayBuffer:async()=>{throw new Error('must not read unrelated bytes');},text:async()=>{throw new Error('must not read unrelated text');}};
 const many=Array.from({length:1001},(_,i)=>({name:`notes/${i}.txt`,size:1024,arrayBuffer:large.arrayBuffer,text:large.text}));
 const r=await scanFolder([large,...many,file('calibration/A.csv',rows('2020-01-01'))]);
 assert.equal(r.inventory.length,1003);assert.equal(r.loaded.events.length,1);
});
test('supported tables are not rejected based on declared MB size',async()=>{
 const f=file('calibration/A.csv',rows('2020-01-01'));const large={name:f.name,size:150*1024**2,arrayBuffer:()=>f.arrayBuffer(),text:()=>f.text()};
 const r=await scanFolder([large]);assert.equal(r.loaded.events.length,1);assert.ok(!r.issues.some(x=>/MB/.test(x)));
});
test('incremental conversation imports retain previous data and can refresh a ZIP without duplicates',async()=>{
 const bytes=zipSync({'calibration/A.csv':strToU8(rows('2020-01-01'))}),z=new File([bytes],'events.zip');
 const first=await scanFolder([z]);assert.equal(first.loaded.events.length,1);
 const second=await scanFolder([file('validation/B.csv',rows('2021-01-01'))],{previous:first});assert.equal(second.loaded.events.length,2);assert.equal(second.quality.ok,true);
 const third=await scanFolder([z],{previous:second});assert.equal(third.loaded.events.length,2);assert.equal(third.quality.ok,true);
});
test('same relative name from a different physical source requires an explicit replacement decision',async()=>{
 const a=file('A.csv',rows('2020-01-01')),b=file('A.csv',rows('2021-01-01'));Object.defineProperty(a,'physicalPath',{value:'D:/one/A.csv'});Object.defineProperty(b,'physicalPath',{value:'D:/two/A.csv'});
 await assert.rejects(scanFolder([b],{previous:await scanFolder([a])}),/同名文件/);
});
