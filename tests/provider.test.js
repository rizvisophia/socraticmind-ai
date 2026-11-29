import test from 'node:test';
import assert from 'node:assert/strict';
import { createOpenAIProvider } from '../src/openai.js';
import { loadConfig } from '../src/config.js';
import { image } from '../src/validate.js';
import { buildInstructions } from '../src/tutor.js';
import { Sessions, RateLimiter } from '../src/sessions.js';
const config=loadConfig({OPENAI_API_KEY:'test-only-key',OPENAI_MODEL:'test-only-model'});
const good={status:'completed',output:[{type:'reasoning',id:'r1',encrypted_content:'opaque-test-value'},{type:'message',role:'assistant',content:[{type:'output_text',text:'What do you think?'}]}]};
test('adapter sends documented Responses payload and preserves reasoning items',async()=>{
  let request;
  const provider=createOpenAIProvider(config,async(url,options)=>{request={url,options};return Response.json(good);});
  const result=await provider({instructions:'Teach',input:[{role:'user',content:'Explain a concept'}]});
  assert.equal(request.url,'https://api.openai.com/v1/responses');
  assert.equal(request.options.headers.Authorization,'Bearer test-only-key');
  const body=JSON.parse(request.options.body);
  assert.equal(body.store,false);assert.equal(body.instructions,'Teach');assert.equal(body.model,'test-only-model');
  assert.deepEqual(body.include,['reasoning.encrypted_content']);assert.equal(body.max_output_tokens,1500);
  assert.equal(result.reply,'What do you think?');assert.equal(result.output[0].encrypted_content,'opaque-test-value');
});
test('adapter handles provider refusal as readable text',async()=>{
  const provider=createOpenAIProvider(config,async()=>Response.json({status:'completed',output:[{type:'message',role:'assistant',content:[{type:'refusal',refusal:'I can help with a safe alternative.'}]}]}));
  assert.match((await provider({instructions:'',input:[]})).reply,/safe alternative/);
});
test('adapter rejects incomplete, empty, malformed and failing provider responses',async()=>{
  const cases=[
    [async()=>Response.json({status:'incomplete',output:[]}),502],
    [async()=>Response.json({status:'completed',output:[]}),502],
    [async()=>new Response('invalid-json'),502],
    [async()=>Response.json({error:'private detail'},{status:401}),502],
    [async()=>Response.json({error:'private detail'},{status:429}),503],
    [async()=>Response.json({error:'private detail'},{status:500}),502],
    [async()=>{throw new Error('private network detail');},504],
  ];
  for(const [fake,status] of cases){const provider=createOpenAIProvider(config,fake);await assert.rejects(provider({instructions:'',input:[]}),error=>error.status===status&&!error.message.includes('private'));}
});
test('missing credentials never trigger a provider call',async()=>{
  let called=false;
  const provider=createOpenAIProvider(loadConfig({}),async()=>{called=true;return Response.json(good);});
  await assert.rejects(provider({instructions:'',input:[]}),error=>error.code==='configuration_required');assert.equal(called,false);
});
test('configuration checks origin and production access protections',()=>{
  assert.deepEqual(loadConfig({}).missing,['OPENAI_API_KEY','OPENAI_MODEL']);
  assert.equal(loadConfig({OPENAI_API_KEY:'test'}).configured,false);
  assert.throws(()=>loadConfig({APP_ORIGIN:'http://localhost:3000/'}));
  assert.throws(()=>loadConfig({NODE_ENV:'production'}));
  assert.throws(()=>loadConfig({PORT:'not-a-number'}));
  assert.doesNotThrow(()=>loadConfig({NODE_ENV:'production',APP_ORIGIN:'https://app.example',APP_ACCESS_CODE:'a'.repeat(32)}));
});
test('session capacity, expiration and rate-window cleanup remain bounded',()=>{
  let now=0;
  const sessions=new Sessions({maximum:1,ttlMs:100,now:()=>now});
  const s=sessions.create();assert.throws(()=>sessions.create());
  now=101;assert.equal(sessions.get(s.id),undefined);assert.doesNotThrow(()=>sessions.create());
  const limiter=new RateLimiter({maximum:1,windowMs:100,now:()=>now});limiter.take('a');assert.throws(()=>limiter.take('a'));now=202;assert.doesNotThrow(()=>limiter.take('a'));
});
test('large attachment rejected before use',()=>{
  const data=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),Buffer.alloc(512*1024)]);
  assert.throws(()=>image('data:image/png;base64,'+data.toString('base64')),error=>error.status===413);
});
test('prompt is course-independent and treats user context as data',()=>{
  for(const course of ['Renaissance painting','Electrical engineering','Macroeconomics','']){
    const prompt=buildInstructions({course,level:'Auto'});assert.ok(prompt.includes(JSON.stringify({course,level:'Auto'})));assert.match(prompt,/any course or topic/);
  }
});
