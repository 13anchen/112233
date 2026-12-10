import test from 'node:test';
import assert from 'node:assert/strict';
import {chatCompletion,uploadAttachment,cleanSettings} from '../server/provider.mjs';
const config={...cleanSettings(),apiKey:'protocol-test-key'},png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jw0cAAAAASUVORK5CYII=';
test('real API adapter preserves image and file content parts instead of dropping them',async()=>{
 const original=globalThis.fetch;let sent;globalThis.fetch=async(url,options)=>{sent=JSON.parse(options.body);return Response.json({choices:[{message:{content:'protocol only'}}]});};
 try{const content=[{type:'text',text:'分析图像和报告'},{type:'image_url',image_url:{url:png}},{type:'file',file_id:'file-api-test-document'}];await chatCompletion(config,{messages:[{role:'user',content}]});assert.deepEqual(sent.messages[1].content,content);await assert.rejects(chatCompletion(config,{messages:[{role:'user',content:[{type:'image_url',image_url:{url:'http://localhost/private'}}]}]}),/图片/);await assert.rejects(chatCompletion(config,{messages:[{role:'assistant',content}]}),/附件/);}finally{globalThis.fetch=original;}
});
test('document upload uses official multipart parsing and expiry, with no fake upload success',async()=>{
 const original=globalThis.fetch;let sent,url;globalThis.fetch=async(u,o)=>{url=u;sent=o;return Response.json({id:'file-api-test-document'});};
 try{const result=await uploadAttachment(config,{name:'报告.pdf',data:btoa('%PDF-1.4\nminimal test')});assert.equal(result.id,'file-api-test-document');assert.equal(url,'https://api.deepseek.com/files');assert.ok(sent.body instanceof FormData);assert.equal(sent.body.get('purpose'),'rich_layout_recognition');assert.equal(sent.body.get('expires_after[seconds]'),'3600');assert.equal(sent.headers['Content-Type'],undefined);globalThis.fetch=async()=>Response.json({}, {status:401});await assert.rejects(uploadAttachment(config,{name:'报告.pdf',data:btoa('%PDF-1.4')}),/401/);}finally{globalThis.fetch=original;}
});
