import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createLocalFiles} from '../server/local-files.mjs';
import {extractLocalPaths} from '../src/engine/local-sources.js';
function removeFixture(root){const target=path.resolve(root);assert.ok(target.startsWith(path.resolve(os.tmpdir())+path.sep)&&path.basename(target).startsWith('hydrolab-'));return fs.rm(target,{recursive:true,force:true});}
test('local grants read data only inside the explicitly selected folder',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'hydrolab-files-'));
 t.after(()=>removeFixture(root));await fs.mkdir(path.join(root,'nested'));await fs.writeFile(path.join(root,'nested/a.csv'),'date,P,PET,Q');await fs.writeFile(path.join(root,'.env.local'),'SECRET');await fs.writeFile(path.join(root,'passwords.csv'),'SECRET');await fs.writeFile(path.join(root,'script.py'),'not executed');
 const local=createLocalFiles(),g=await local.grant(root);assert.ok(g.files.some(f=>f.path==='nested/a.csv'));assert.ok(!g.files.some(f=>['.env.local','passwords.csv'].includes(f.path)));
 assert.equal((await local.read(g.id,'nested/a.csv')).toString(),'date,P,PET,Q');
 await assert.rejects(local.read(g.id,'../outside.csv'),/路径|范围/);await assert.rejects(local.read(g.id,'.env.local'),/允许|支持|凭据/);await assert.rejects(local.read(g.id,'script.py'),/支持|允许/);await assert.rejects(local.read('unknown','a.csv'),/授权/);
 await assert.rejects(local.grant(path.parse(root).root),/根目录/);await assert.rejects(local.grant(path.join(root,'missing')),/不存在/);
});
test('linked directories cannot expand the selected read scope',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'hydrolab-link-')),outside=await fs.mkdtemp(path.join(os.tmpdir(),'hydrolab-outside-'));
 t.after(()=>removeFixture(root));t.after(()=>removeFixture(outside));await fs.writeFile(path.join(outside,'private.csv'),'outside');
 try{await fs.symlink(outside,path.join(root,'link'),process.platform==='win32'?'junction':'dir');}catch(e){if(e.code==='EPERM'){t.skip('symlink privilege unavailable');return;}throw e;}
 const local=createLocalFiles(),g=await local.grant(root);assert.equal(g.files.length,0);assert.equal(g.skipped.length,1);await assert.rejects(local.read(g.id,'link/private.csv'),/范围/);
});
test('file grants cannot read a sibling and missing files are explicit',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'hydrolab-file-'));t.after(()=>removeFixture(root));await fs.writeFile(path.join(root,'a.csv'),'a');await fs.writeFile(path.join(root,'b.csv'),'b');
 const local=createLocalFiles(),g=await local.grant(path.join(root,'a.csv'));assert.equal((await local.read(g.id,'a.csv')).toString(),'a');await assert.rejects(local.read(g.id,'b.csv'),/范围|授权/);
});
test('user paths support quoted spaces and Chinese separators without treating normal text as a path',()=>{
 assert.deepEqual(extractLocalPaths('读取“D:\\01 博士\\数据”，用 HBV 模拟。'),['D:\\01 博士\\数据']);
 assert.deepEqual(extractLocalPaths('文件在 C:/data/run.zip，使用新安江。'),['C:/data/run.zip']);assert.deepEqual(extractLocalPaths('为什么洪峰偏低？'),[]);
});
