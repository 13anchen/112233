import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createStandaloneServer} from '../server/standalone.mjs';

const secret='standalone-test-session-secret-32-characters';
async function fixture(t,overrides={}){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'hydrolab-standalone-'));
 await fs.mkdir(path.join(root,'dist/client/assets'),{recursive:true});
 await fs.writeFile(path.join(root,'dist/client/index.html'),'<!doctype html><title>HydroLab fixture</title>');
 await fs.writeFile(path.join(root,'dist/client/assets/app.js'),'console.log("fixture");');
 await fs.writeFile(path.join(root,'.env.local'),'PRIVATE_FILE_MUST_NOT_BE_SERVED');
 const server=createStandaloneServer({root,secret,production:false,publicOrigin:'',...overrides});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base=`http://127.0.0.1:${server.address().port}`;
 t.after(async()=>{await new Promise(resolve=>server.close(resolve));const resolved=path.resolve(root);assert.ok(resolved.startsWith(path.resolve(os.tmpdir())+path.sep)&&path.basename(resolved).startsWith('hydrolab-standalone-'));await fs.rm(resolved,{recursive:true,force:true});});
 const post=(route,body,extra={})=>fetch(base+route,{method:'POST',headers:{Origin:base,'X-Hydrolab-Token':'same-origin','Content-Type':'application/json',...extra},body:typeof body==='string'?body:JSON.stringify(body)});
 return {base,post};
}
test('standalone serves UI and health without a ChatGPT account and hides private paths',async t=>{
 const {base}=await fixture(t);
 const index=await fetch(base+'/');assert.equal(index.status,200);assert.match(await index.text(),/HydroLab fixture/);
 assert.equal((await fetch(base+'/healthz')).status,200);
 assert.equal((await fetch(base+'/assets/missing.js')).status,404);
 const asset=await fetch(base+'/assets/app.js');assert.match(asset.headers.get('cache-control'),/immutable/);
 for(const route of ['/.env.local','/%2e%2e%2f.env.local','/%5c.env.local'])assert.equal((await fetch(base+route)).status,404);
 assert.match(await(await fetch(base+'/workspace')).text(),/HydroLab fixture/);
});
test('browser settings are encrypted and isolated instead of replacing a global owner key',async t=>{
 const {base,post}=await fixture(t);
 let status=await(await fetch(base+'/api/status')).json();assert.equal(status.deployment,'standalone');assert.equal(status.keyConfigured,false);
 const saved=await post('/api/settings',{apiKey:'test-browser-one-key',model:'deepseek-flash'});
 assert.equal(saved.status,200);const cookie=saved.headers.get('set-cookie');assert.match(cookie,/HttpOnly/);assert.match(cookie,/SameSite=Strict/);assert.ok(!cookie.includes('test-browser-one-key'));
 const browserCookie=cookie.split(';')[0];
 status=await(await fetch(base+'/api/status',{headers:{Cookie:browserCookie}})).json();assert.equal(status.keyConfigured,true);assert.equal(status.apiKey,undefined);
 assert.equal((await(await fetch(base+'/api/status')).json()).keyConfigured,false);
 const clear=await post('/api/settings',{clearKey:true},{Cookie:browserCookie});
 const clearCookie=clear.headers.get('set-cookie').split(';')[0];
 assert.equal((await(await fetch(base+'/api/status',{headers:{Cookie:clearCookie}})).json()).keyConfigured,false);
});
test('standalone rejects cross-origin or malformed requests before calling provider',async t=>{
 let calls=0;
 const provider={testConnection:async()=>{calls++;return{ok:true};},chatCompletion:async()=>({}),generateReport:async()=>({})};
 const {base,post}=await fixture(t,{provider});
 assert.equal((await post('/api/test-connection',{}, {Origin:'https://other.invalid'})).status,403);
 assert.equal((await post('/api/test-connection',{}, {'X-Hydrolab-Token':'wrong'})).status,403);
 assert.equal((await post('/api/test-connection','{')).status,400);
 assert.equal((await post('/api/test-connection',[])).status,400);
 assert.equal((await post('/api/test-connection',{}, {'Content-Type':'text/plain'})).status,415);
 assert.equal(calls,0);
 assert.equal((await fetch(base+'/api/unknown')).status,404);
});
test('independent report route forwards real evidence and the current browser credential',async t=>{
 let received;
 const {post}=await fixture(t,{provider:{testConnection:async()=>({}),chatCompletion:async()=>({}),generateReport:async(settings,payload)=>{received={settings,payload};return{content:'fixture adapter response',model:'adapter-test'};}}});
 const saved=await post('/api/settings',{apiKey:'one-browser-unit-test-key'});
 const cookie=saved.headers.get('set-cookie').split(';')[0];
 const evidence={schema:'hydrolab-report-evidence-v1',model:{name:'GR4H'},metrics:{calibration:{NSE:.6}}};
 const response=await post('/api/report',{evidence},{Cookie:cookie});assert.equal(response.status,200);
 assert.equal(received.settings.apiKey,'one-browser-unit-test-key');assert.deepEqual(received.payload.evidence,evidence);
 assert.equal((await response.json()).model,'adapter-test');
});
test('public production requires a separate encryption secret and an HTTPS origin',()=>{
 assert.throws(()=>createStandaloneServer({secret:'short'}),/32/);
 assert.throws(()=>createStandaloneServer({secret,production:true,publicOrigin:''}),/PUBLIC_ORIGIN/);
 assert.throws(()=>createStandaloneServer({secret,production:true,publicOrigin:'http://example.com'}),/HTTPS/);
 assert.throws(()=>createStandaloneServer({secret,publicOrigin:'https://example.com/path'}),/无路径/);
});
test('Render production origin works behind HTTP ingress and sets a Secure isolated cookie',async t=>{
 const previous=process.env.RENDER_EXTERNAL_URL;
 process.env.RENDER_EXTERNAL_URL='https://hydrolab-unit-test.onrender.com';
 let server;
 try{server=createStandaloneServer({secret,production:true});}finally{if(previous===undefined)delete process.env.RENDER_EXTERNAL_URL;else process.env.RENDER_EXTERNAL_URL=previous;}
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const base=`http://127.0.0.1:${server.address().port}`;
 assert.equal((await fetch(base+'/healthz')).status,200);
 const post=origin=>fetch(base+'/api/settings',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','X-Hydrolab-Token':'same-origin'},body:JSON.stringify({apiKey:'render-cookie-unit-test'})});
 const response=await post('https://hydrolab-unit-test.onrender.com');
 assert.equal(response.status,200);assert.match(response.headers.get('set-cookie'),/; Secure;/);
 assert.ok(!response.headers.get('set-cookie').includes('render-cookie-unit-test'));
 assert.equal((await post('http://hydrolab-unit-test.onrender.com')).status,403);
 assert.equal((await post('https://different.onrender.com')).status,403);
});
test('explicit custom origin takes precedence over Render default hostname',async t=>{
 const server=createStandaloneServer({secret,production:true,publicOrigin:'https://hydrology.example.org'});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const base=`http://127.0.0.1:${server.address().port}`;
 const response=await fetch(base+'/api/settings',{method:'POST',headers:{Origin:'https://hydrology.example.org','Content-Type':'application/json','X-Hydrolab-Token':'same-origin'},body:JSON.stringify({clearKey:true})});
 assert.equal(response.status,200);assert.match(response.headers.get('set-cookie'),/; Secure;/);
});
test('local file routes are opt-in, same-origin protected and absent on public production',async t=>{
 const off=await fixture(t);assert.equal((await off.post('/api/local/grant',{path:'C:/data'})).status,403);
 const on=await fixture(t,{localFiles:true});assert.equal((await(await fetch(on.base+'/api/status')).json()).localFiles,true);
 const file=path.join(os.tmpdir(),'hydrolab-local-route-'+Date.now()+'.csv');await fs.writeFile(file,'date,P,PET,Q');t.after(()=>fs.unlink(file));
 assert.equal((await on.post('/api/local/grant',{path:file},{Origin:'https://other.invalid'})).status,403);
 const response=await on.post('/api/local/grant',{path:file});assert.equal(response.status,200);const g=await response.json();const data=await on.post('/api/local/read',{id:g.id,path:path.basename(file)});assert.equal(await data.text(),'date,P,PET,Q');
 const publicServer=await fixture(t,{localFiles:true,production:true,publicOrigin:'https://hydrolab.example'});assert.equal((await(await fetch(publicServer.base+'/api/status')).json()).localFiles,false);
});

test('ML dependency probe cannot replace the workspace cookie while an early job starts',async t=>{
 const {base,post}=await fixture(t);
 const probe=fetch(base+'/api/ml/status');
 const initial=await fetch(base+'/api/status'),cookie=initial.headers.get('set-cookie').split(';')[0];
 const dependency=await probe;assert.equal(dependency.status,200);assert.equal(dependency.headers.get('set-cookie'),null);
 const started=await post('/api/ml/jobs',{action:'estimate',events:[]},{Cookie:cookie});assert.equal(started.status,200);
 const {id}=await started.json();const polled=await post('/api/ml/job',{id},{Cookie:cookie});assert.equal(polled.status,200);
 assert.equal((await post('/api/ml/job',{id})).status,404);await post('/api/ml/cancel',{id},{Cookie:cookie});
});
