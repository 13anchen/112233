import test from 'node:test';
import assert from 'node:assert/strict';
import {zipSync,strToU8} from 'fflate';
import {readZipFiles} from '../src/engine/archive-import.js';
test('ZIP is read by slices and unrelated entries are never inflated',async()=>{
 const data=zipSync({'nested/data.csv':strToU8('date,P,PET,Q\n2020-01-01,1,.1,2'),'nested/large.bin':new Uint8Array(2*1024**2),'nested/unused.json':strToU8('{"unrelated":true}')});
 const blob=new Blob([data]);let reads=0;const progress=[];
 const source={size:blob.size,slice:(a,b)=>{reads++;return blob.slice(a,b);},arrayBuffer:async()=>{throw new Error('whole archive read is forbidden');}};
 const result=await readZipFiles(source,{onProgress:p=>progress.push(p)});
 assert.equal(result.length,3);assert.ok(reads>0);assert.match(await result.find(f=>f.name.endsWith('csv')).text(),/date,P/);
 await assert.rejects(()=>result.find(f=>f.name.endsWith('unused.json')).arrayBuffer(),/未识别/);
 const ignored=result.find(f=>f.name.endsWith('bin'));assert.equal(ignored.size,2*1024**2);await assert.rejects(()=>ignored.arrayBuffer(),/未识别/);assert.ok(progress.length>0);
});
test('invalid ZIP and unsafe paths remain explicit errors',async()=>{
 await assert.rejects(()=>readZipFiles(new Blob(['broken'])),/ZIP|zip|格式|signature/i);
 const bytes=zipSync({'../escape.csv':strToU8('data')});await assert.rejects(()=>readZipFiles(new Blob([bytes])),/路径/);
});
