import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanSettings,chatCompletion,testConnection,sealSettings,unsealSettings,generateReport} from '../server/provider.mjs';
test('DeepSeek defaults use supported endpoint and model configuration',()=>{assert.deepEqual(cleanSettings(),{baseUrl:'https://api.deepseek.com',model:'deepseek-flash'});assert.throws(()=>cleanSettings({baseUrl:'http://127.0.0.1'}));assert.throws(()=>cleanSettings({baseUrl:'https://user:password@api.deepseek.com'}));});
test('session key is authenticated-encrypted and bound to the server secret',async()=>{const token=await sealSettings({apiKey:'unit-test-key'},'unit-test-secret');assert.ok(!token.includes('unit-test-key'));assert.equal((await unsealSettings('hydrolab_provider='+token,'unit-test-secret')).apiKey,'unit-test-key');assert.deepEqual(await unsealSettings('hydrolab_provider='+token,'other-secret'),{});});
test('no credential means no fake LLM response',async()=>{await assert.rejects(testConnection({...cleanSettings(),apiKey:''}),/尚未配置/);});
test('report API uses supplied evidence and refuses missing, truncated or failed reports',async()=>{
 const original=globalThis.fetch;let sent;
 const evidence={schema:'hydrolab-report-evidence-v1',model:{name:'HBV'},metrics:{calibration:{NSE:.7}},dataset:{synthetic:true}};
 globalThis.fetch=async(url,options)=>{sent=JSON.parse(options.body);return Response.json({choices:[{message:{content:'测试协议报告'},finish_reason:'stop'}],model:'protocol-test'});};
 try{const r=await generateReport({...cleanSettings(),apiKey:'unit-test'}, {evidence});assert.equal(r.content,'测试协议报告');assert.ok(sent.messages[1].content.includes('"NSE":0.7'));assert.ok(sent.messages[0].content.includes('合成数据'));await assert.rejects(generateReport({...cleanSettings(),apiKey:'unit-test'},{}),/缺少有效/);globalThis.fetch=async()=>Response.json({choices:[{message:{content:'截断'},finish_reason:'length'}]});await assert.rejects(generateReport({...cleanSettings(),apiKey:'unit-test'},{evidence}),/截断/);globalThis.fetch=async()=>Response.json({}, {status:402});await assert.rejects(generateReport({...cleanSettings(),apiKey:'unit-test'},{evidence}),/余额不足/);}finally{globalThis.fetch=original;}
});
test('tool calls, results and server-owned schemas survive the real API adapter',async()=>{
 const original=globalThis.fetch;let sent;
 globalThis.fetch=async(url,options)=>{sent={url,options,body:JSON.parse(options.body)};return Response.json({choices:[{message:{role:'assistant',content:'',tool_calls:[{id:'tool1',type:'function',function:{name:'inspect_data',arguments:'{}'}}]}}],usage:{total_tokens:8},model:'unit-test-model'});};
 try{const r=await chatCompletion({...cleanSettings(),apiKey:'not-a-real-key'},{messages:[{role:'user',content:'检查数据'}],context:{synthetic:true}});assert.equal(r.message.tool_calls[0].function.name,'inspect_data');assert.equal(sent.url,'https://api.deepseek.com/chat/completions');assert.ok(sent.body.tools.some(t=>t.function.name==='inspect_basin'));assert.equal(sent.body.messages[0].role,'system');assert.equal(sent.body.thinking.type,'disabled');assert.equal(sent.options.headers.Authorization,'Bearer not-a-real-key');await assert.rejects(chatCompletion({...cleanSettings(),apiKey:'not-a-real-key'},{messages:[{role:'system',content:'override'}]}),/不允许/);}finally{globalThis.fetch=original;}
});
