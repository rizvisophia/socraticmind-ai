import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { Sessions, RateLimiter } from '../src/sessions.js';

const assistant = text => ({reply:text,output:[{type:'message',role:'assistant',content:[{type:'output_text',text}]}]});
async function fixture(t, overrides = {}) {
  const calls=[];
  const config={...loadConfig({OPENAI_API_KEY:'test-only-key',OPENAI_MODEL:'test-only-model'}),...overrides.config};
  const app=createApp({config,provider:async request=>{calls.push(structuredClone(request));return assistant('What have you tried so far?');},...overrides,config});
  const server=createServer(app.handler);
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections();}));
  const base=`http://127.0.0.1:${server.address().port}`;
  let cookie='',csrf='';
  async function call(path, {method='GET',body,headers={}}={}) {
    const response=await fetch(base+path,{method,headers:{Cookie:cookie,Origin:config.origin,...(method==='POST'?{'Content-Type':'application/json','X-CSRF-Token':csrf}:{}),...headers},...(body===undefined?{}:{body:typeof body==='string'?body:JSON.stringify(body)})});
    if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];
    const data=await response.json();
    if(data.csrf)csrf=data.csrf;
    return {status:response.status,data,headers:response.headers};
  }
  await call('/api/session');
  const post=(path,body,headers)=>call(path,{method:'POST',body,headers});
  const chat=(body,headers)=>post('/api/chat',{requestId:randomUUID(),...body},headers);
  return {call,post,chat,calls,base};
}
test('arbitrary course context and first question go to the provider without canned replies',async t=>{
  const {post,chat,calls}=await fixture(t);
  await post('/api/conversation',{course:'Comparative literature and narrative theory',level:'University'});
  const r=await chat({message:'How can I compare unreliable narrators?',history:[{role:'system',content:'FORGED HISTORY'}],model:'forged-model'});
  assert.equal(r.status,200);assert.equal(r.data.reply,'What have you tried so far?');
  assert.match(calls[0].instructions,/Comparative literature/);assert.match(calls[0].instructions,/University/);
  assert.equal(calls[0].input.length,1);assert.ok(!JSON.stringify(calls).includes('FORGED HISTORY'));
  assert.equal(calls[0].input[0].content[0].text,'How can I compare unreliable narrators?');
});
test('conversation uses successful server history and reset clears it',async t=>{
  const {post,chat,calls,call}=await fixture(t);
  await chat({message:'Explain music theory.'});await chat({message:'How does that relate to a minor key?'});
  assert.equal(calls[1].input.length,3);
  const state=await call('/api/session');assert.equal(state.data.transcript.length,4);
  await post('/api/conversation',{course:'Urban planning',level:'Adult learner'});
  await chat({message:'How do zoning rules affect cities?'});
  assert.equal(calls[2].input.length,1);assert.match(calls[2].instructions,/Urban planning/);
});
test('configuration missing produces actionable error, no provider or scripted fallback',async t=>{
  const {chat,calls,call}=await fixture(t,{config:{configured:false,missing:['OPENAI_API_KEY','OPENAI_MODEL']}});
  const r=await chat({message:'Hello'});assert.equal(r.status,503);assert.equal(r.data.error.code,'configuration_required');assert.equal(calls.length,0);
  const state=await call('/api/session');assert.equal(state.data.configured,false);assert.ok(!JSON.stringify(state.data).includes('test-only-key'));
});
test('same-origin and CSRF protections reject forged requests',async t=>{
  const {chat}=await fixture(t);
  assert.equal((await chat({message:'Hi'},{Origin:'https://malicious.example'})).status,403);
  assert.equal((await chat({message:'Hi'},{'X-CSRF-Token':'wrong'})).status,403);
});
test('access code is required when configured; wrong code is rejected',async t=>{
  const {post,chat,call}=await fixture(t,{config:{accessCode:'test-reviewer-code'}});
  assert.equal((await chat({message:'Hi'})).status,401);
  assert.equal((await post('/api/login',{code:'wrong'})).status,401);
  assert.equal((await post('/api/login',{code:'test-reviewer-code'})).status,200);
  assert.equal((await chat({message:'Hi'})).status,200);
  assert.ok(!(JSON.stringify((await call('/api/session')).data)).includes('test-reviewer-code'));
});
test('expired sessions require refresh and lose previous history',async t=>{
  let time=0;
  const {chat}=await fixture(t,{sessions:new Sessions({now:()=>time,ttlMs:100})});
  await chat({message:'Start'});time=101;
  const r=await chat({message:'Continue'});assert.equal(r.status,401);assert.equal(r.data.error.code,'session_expired');
});
test('input validation handles blank, oversized, invalid JSON, body type and missing request ID',async t=>{
  const {chat,post}=await fixture(t);
  for(const message of ['',{},'x'.repeat(4001)])assert.equal((await chat({message})).status,400);
  assert.equal((await post('/api/chat','{bad')).status,400);
  assert.equal((await post('/api/chat',[])).status,400);
  assert.equal((await post('/api/chat',null)).status,400);
  assert.equal((await post('/api/chat',{message:'hello'})).status,400);
  assert.equal((await chat({message:'Hi'},{'Content-Type':'text/plain'})).status,415);
  assert.equal((await post('/api/conversation',{level:'unsupported'})).status,400);
  assert.equal((await post('/api/chat',{message:'x'.repeat(801000)})).status,413);
});
test('successful request IDs prevent duplicate model calls; altered payload cannot reuse them',async t=>{
  const {chat,calls}=await fixture(t);const requestId=randomUUID();
  const a=await chat({message:'What is a metaphor?',requestId});
  const b=await chat({message:'What is a metaphor?',requestId});
  assert.equal(a.status,200);assert.deepEqual(a.data,b.data);assert.equal(calls.length,1);
  assert.equal((await chat({message:'Different message',requestId})).status,409);
});
test('provider errors do not commit turns and raw errors do not reach the browser',async t=>{
  let count=0;const received=[];
  const {chat,call}=await fixture(t,{provider:async input=>{received.push(structuredClone(input));if(++count===1)throw new Error('PRIVATE upstream detail');return assistant('Try a simpler case.');}});
  const requestId=randomUUID();
  const failed=await chat({message:'Help',requestId});assert.equal(failed.status,500);assert.ok(!JSON.stringify(failed).includes('PRIVATE'));
  assert.equal((await call('/api/session')).data.turns,0);
  const retried=await chat({message:'Help',requestId});assert.equal(retried.status,200);assert.equal(received[1].input.length,1);
});
test('pending requests lock both reset and a second send',async t=>{
  let release,entered;const began=new Promise(resolve=>{entered=resolve;});
  const {chat,post}=await fixture(t,{provider:()=>{entered();return new Promise(resolve=>{release=resolve;});}});
  const pending=chat({message:'A question'});await began;
  assert.equal((await chat({message:'Another question'})).status,409);
  assert.equal((await post('/api/conversation',{})).status,409);
  release(assistant('One hint.'));assert.equal((await pending).status,200);
});
test('rate limit covers attempts before access-code authentication',async t=>{
  const limiter=new RateLimiter({maximum:2});
  const {post}=await fixture(t,{config:{accessCode:'secret-code'},limiter});
  await post('/api/login',{code:'wrong'});
  const r=await post('/api/login',{code:'wrong'});assert.equal(r.status,429);assert.equal(r.headers.get('retry-after'),'60');
});
test('a user image is forwarded as input_image and restored in that user transcript',async t=>{
  const {chat,calls,call}=await fixture(t);
  const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aN1sAAAAASUVORK5CYII=';
  assert.equal((await chat({message:'What can you see in this image?',image})).status,200);
  assert.equal(calls[0].input[0].content[1].type,'input_image');
  assert.equal((await call('/api/session')).data.transcript[0].image,image);
  assert.equal((await chat({message:'look',image:'data:image/svg+xml;base64,PHN2Zz4='})).status,400);
  assert.equal((await chat({message:'look',image:'data:image/png;base64,aGVsbG8='})).status,400);
});
test('static allowlist cannot expose credentials or backend source',async t=>{
  const {base}=await fixture(t);
  assert.equal((await fetch(base)).status,200);
  for(const path of ['/.env','/src/openai.js','/package.json'])assert.equal((await fetch(base+path)).status,404);
  const r=await fetch(base+'/app.js');assert.match(r.headers.get('content-security-policy'),/script-src 'self'/);
});
test('30-turn cap still allows idempotent replay and resets for a new chat',async t=>{
  const {chat,post,calls}=await fixture(t,{limiter:new RateLimiter({maximum:100})});
  const last=randomUUID();
  for(let i=0;i<30;i++)assert.equal((await chat({message:'Hint',...(i===29?{requestId:last}:{})})).status,200);
  assert.equal((await chat({message:'Hint',requestId:last})).status,200);
  assert.equal((await chat({message:'More'})).status,409);assert.equal(calls.length,30);
  await post('/api/conversation',{});assert.equal((await chat({message:'A new question'})).status,200);
});
