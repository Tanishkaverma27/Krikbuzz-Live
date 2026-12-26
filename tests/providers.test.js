import {test} from 'node:test'
import assert from 'node:assert/strict'
import {provider} from '../server/src/providers.js'
import {moderate} from '../server/src/social.js'
const env={LLM_URL:'https://example.org/test',LLM_MODEL:'mock',LLM_API_KEY:'one',GROQ_API_KEY:'two'}
const success=content=>Response.json({choices:[{message:{content}}]})
test('primary 429 sends chat to Groq and skips the cooling route on subsequent requests',async()=>{
  const calls=[]
  const model=provider(env,async(url,opts)=>{
    calls.push([new URL(url).host,opts.headers.Authorization])
    if(url===env.LLM_URL) return new Response('',{status:429})
    assert.equal(JSON.parse(opts.body).model,'openai/gpt-oss-20b')
    return success('ALLOW')
  })
  assert.equal(await moderate(model,'Hello everyone'),'ALLOW')
  assert.equal(await moderate(model,'What a match'),'ALLOW')
  assert.deepEqual(calls,[['example.org','Bearer one'],['api.groq.com','Bearer two'],['api.groq.com','Bearer two']])
})
test('a block is final and does not contact a second provider',async()=>{
  const model=provider(env,async url=>{assert.equal(url,env.LLM_URL);return success('BLOCK')})
  assert.equal(await moderate(model,'taunt'),'BLOCK')
})
test('without optional credentials a quota error stays on the primary',async()=>{
  let calls=0
  const model=provider({...env,GROQ_API_KEY:''},async url=>{
    assert.equal(url,env.LLM_URL)
    calls++
    return Response.json({error:{message:'RequestsPerDay'}},{status:429})
  })
  await assert.rejects(moderate(model,'hi'),{status:429,limit:'daily quota'})
  await assert.rejects(moderate(model,'hi'),{status:429,cooldown:true})
  assert.equal(calls,1)
})
test('both providers respect retry headers when exhausted',async()=>{
  let calls=0
  const model=provider(env,async()=>{calls++;return new Response('',{status:429,headers:{'Retry-After':'120'}})})
  await assert.rejects(moderate(model,'hi'),e=>e.status===429&&e.retryMs>110000)
  await assert.rejects(moderate(model,'hi'),{status:429,cooldown:true})
  assert.equal(calls,2)
})
test('automatic commentary limits do not put chat in cooldown',async()=>{
  let calls=0
  const model=provider({...env,LLM_COMMENTARY_LIMIT:'1',GROQ_COMMENTARY_LIMIT:'0'},async()=>{
    calls++
    return success('ALLOW')
  })
  await model('commentary',{},{background:true})
  assert.equal(await model('commentary',{},{background:true}),null)
  assert.equal(await moderate(model,'great match'),'ALLOW')
  assert.equal(calls,2)
})
test('explicit Groq selection keeps the same endpoint and background cap',async()=>{
  let calls=0
  const model=provider({GROQ_API_KEY:'test',GROQ_MODEL:'openai/gpt-oss-120b',GROQ_COMMENTARY_LIMIT:'0'},async(url,opts)=>{
    calls++
    assert.equal(url,'https://api.groq.com/openai/v1/chat/completions')
    assert.equal(JSON.parse(opts.body).model,'openai/gpt-oss-120b')
    return success('ALLOW')
  })
  assert.equal(await model('commentary',{},{background:true}),null)
  assert.equal(await moderate(model,'Great shot'),'ALLOW')
  assert.equal(calls,1)
  assert.throws(()=>provider({GROQ_API_KEY:'test',GROQ_MODEL:'wrong'}),/Unsupported/)
})
test('background failures distinguish both providers without leaking raw responses',async()=>{
  const model=provider(env,async url=>url===env.LLM_URL?
    Response.json({error:'secret text'},{status:429}):
    Response.json({error:'daily quota secret text'},{status:429}))
  await assert.rejects(model('commentary',{},{background:true}),e=>{
    assert.equal(e.diagnostic,'Primary AI HTTP 429 (rate or quota limit) · Groq openai/gpt-oss-20b HTTP 429 (daily quota)')
    return true
  })
})
test('empty primary reply can fall back without overriding a moderation verdict',async()=>{
  const model=provider(env,async url=>url===env.LLM_URL?success(''):success('BLOCK'))
  assert.equal(await moderate(model,'test'),'BLOCK')
})

test('OpenRouter remains available to chat after two background quota errors',async()=>{
  const calls=[]
  const model=provider({...env,OPENROUTER_API_KEY:'three',OPENROUTER_MODEL:'vendor/model'},async(url,opts)=>{
    calls.push(url)
    if(calls.length<=2)return new Response('',{status:429})
    assert.equal(url,'https://openrouter.ai/api/v1/chat/completions')
    assert.equal(opts.headers.Authorization,'Bearer three')
    assert.equal(JSON.parse(opts.body).model,'vendor/model')
    return success('BLOCK')
  })
  assert.equal(await model('commentary',{},{background:true}),null)
  assert.equal(calls.length,2)
  assert.equal(await moderate(model,'test'),'BLOCK')
  assert.equal(calls.length,3)
})
test('OpenRouter background requests require an explicit budget',async()=>{
  const config={OPENROUTER_API_KEY:'three',OPENROUTER_MODEL:'vendor/model',OPENROUTER_COMMENTARY_LIMIT:'1'}
  const model=provider(config,async()=>success('ok'))
  assert.equal(await model('a',{},{background:true}),'ok')
  assert.equal(await model('a',{},{background:true}),null)
  assert.throws(()=>provider({...config,OPENROUTER_MODEL:''}),/Configure both/)
})

test('free router has room for longer outputs and rejects truncated verdicts',async()=>{
  const model=provider({OPENROUTER_API_KEY:'test',OPENROUTER_MODEL:'openrouter/free'},async(_,opts)=>{
    assert.equal(JSON.parse(opts.body).max_tokens,512)
    return Response.json({choices:[{finish_reason:'length',message:{content:'ALLOW'}}]})
  })
  await assert.rejects(moderate(model,'test'),e=>e.diagnostic.includes('output token limit reached'))
})
test('embedded quota errors activate cooldown even on HTTP 200',async()=>{
  for(const nested of [true,false]){
    let calls=0
    const model=provider({OPENROUTER_API_KEY:'test',OPENROUTER_MODEL:'openrouter/free'},async()=>{
      calls++
      const error={code:429,message:'daily quota private'}
      return Response.json(nested?{choices:[{error,message:{content:'ALLOW'}}]}:{error})
    })
    await assert.rejects(moderate(model,'test'),e=>e.status===429&&e.limit==='daily quota'&&!e.diagnostic.includes('private'))
    await assert.rejects(moderate(model,'test'),{cooldown:true})
    assert.equal(calls,1)
  }
})

const pair={OPENROUTER_API_KEY:'test',OPENROUTER_MODEL:'a:free',OPENROUTER_FALLBACK_MODEL:'b:free'}
test('upstream throttling skips just that model until Retry-After expires',async t=>{
  t.mock.timers.enable({apis:['Date'],now:1000})
  const seen=[]
  const model=provider(pair,async(_,opts)=>{
    seen.push(JSON.parse(opts.body).model)
    if(seen.length===1)return Response.json({error:{metadata:{raw:'temporarily rate-limited upstream'}}},
      {status:429,headers:{'Retry-After':'120'}})
    return success('BLOCK')
  })
  assert.equal(await moderate(model,'test'),'BLOCK')
  t.mock.timers.tick(61000)
  assert.equal(await moderate(model,'test'),'BLOCK')
  t.mock.timers.tick(60000)
  assert.equal(await moderate(model,'test'),'BLOCK')
  assert.deepEqual(seen,['a:free','b:free','b:free','a:free'])
})
test('daily quota stops both OpenRouter models without another call',async()=>{
  let calls=0
  const model=provider(pair,async()=>{
    calls++
    return Response.json({error:{message:'free-models-per-day'}},{status:429})
  })
  await assert.rejects(moderate(model,'test'),{status:429})
  await assert.rejects(moderate(model,'test'),{cooldown:true})
  assert.equal(calls,1)
})
test('OpenRouter fallback shares the background cap and preserves interactive calls',async()=>{
  const seen=[]
  const model=provider({...pair,OPENROUTER_COMMENTARY_LIMIT:'1'},async(_,opts)=>{
    seen.push(JSON.parse(opts.body).model)
    return success(seen.length===1?'':'ALLOW')
  })
  assert.equal(await model('a',{},{background:true}),null)
  assert.equal(await moderate(model,'test'),'ALLOW')
  assert.deepEqual(seen,['a:free','b:free'])
  for(const id of ['a:free','paid'])assert.throws(()=>provider({...pair,OPENROUTER_FALLBACK_MODEL:id}),/distinct/)
})

test('Gemma throttling and Liquid truncation preserve the final cause and earliest cooldown',async()=>{
  const config={...pair,OPENROUTER_MODEL:'google/gemma-4-26b-a4b-it:free',OPENROUTER_FALLBACK_MODEL:'liquid/lfm-3-1.7b:free'}
  const calls=[]
  const model=provider(config,async(_,opts)=>{
    calls.push(JSON.parse(opts.body).max_tokens)
    if(calls.length===1)return Response.json({error:{message:'rate-limited upstream'}},{status:429})
    return Response.json({choices:[{finish_reason:'length',message:{content:'ALLOW'}}]})
  })
  await assert.rejects(moderate(model,'test'),e=>e.code==='TRUNCATED'&&e.allCooling&&e.retryMs>0&&e.retryMs<=30000)
  assert.deepEqual(calls,[512,2048])
})

test('Liquid receives compact outcomes and its choices stay aligned with live balls',async()=>{
  const {batchLines}=await import('../server/src/highlights.js')
  const outcomes=[4,'Wd',4,0,'W',6]
  const balls=outcomes.map((outcome,i)=>({seq:900+i,outcome,batter:i<5?'Gill':'Kohli',team:'IND',runs:9,wickets:0,overs:'0.3'}))
  const config={...pair,OPENROUTER_FALLBACK_MODEL:'liquid/lfm-3-1.7b:free'}
  const requests=[]
  const model=provider(config,async(_,opts)=>{
    const {messages}=JSON.parse(opts.body)
    requests.push(JSON.parse(messages[1].content))
    if(requests.length===1)return new Response('',{status:429})
    return success(requests.length===2?'[0,1,3,0,2,1,1]':'[0,1,3,0,2,1]')
  })
  let insight
  const lines=await batchLines(balls,model,['first','second'],x=>insight=x)
  assert.equal(lines.length,6)
  assert.equal(lines[0],'Gill · Four!')
  assert.match(lines[2],/IND 9\/0/)
  assert.equal(lines[5],'Kohli · Six runs!')
  assert.equal(insight,'second')
  assert.deepEqual(await batchLines(balls,model),lines)
  assert.ok(requests[0].deliveries[0].options)
  assert.deepEqual(requests.slice(1),[{outcomes,insights:['first','second']},{outcomes}])
})
test('malformed positional replies cannot shift or invent ball commentary',async()=>{
  const {batchLines}=await import('../server/src/highlights.js')
  const balls=[{seq:12,batter:'Gill',outcome:1},{seq:13,batter:'Gill',outcome:4}]
  for(const reply of ['[1]','[1,2,3]','[0,999]','[0,"invented"]','[1,2']){
    assert.deepEqual(await batchLines(balls,async()=>reply),[])
  }
})

test('Liquid batch requests constrain reasoning and report only safe counts for truncated replies',async()=>{
  const model=provider({OPENROUTER_API_KEY:'mock',OPENROUTER_MODEL:'liquid/lfm-3-1.7b:free'},async(_,opts)=>{
    const body=JSON.parse(opts.body)
    if(!JSON.parse(body.messages[1].content).outcomes){
      assert.equal(body.reasoning,undefined)
      assert.equal(body.max_tokens,2048)
      return success('BLOCK')
    }
    assert.equal(body.reasoning.effort,'minimal')
    assert.equal(body.max_tokens,4096)
    return Response.json({usage:{completion_tokens:4096,completion_tokens_details:{reasoning_tokens:4080}},
      choices:[{finish_reason:'length',message:{content:'private text'}}]})
  })
  assert.equal(await moderate(model,'test'),'BLOCK')
  await assert.rejects(model('batch',{deliveries:[{outcome:4},{outcome:1}]}),e=>
    e.code==='TRUNCATED'&&e.diagnostic.includes('4096 completion tokens, 4080 reasoning')&&!e.diagnostic.includes('private'))
})

test('Liquid asks for one style per ball and keeps the optional insight separate',async()=>{
  const {batchLines}=await import('../server/src/highlights.js')
  const balls=Array.from({length:6},(_,i)=>({seq:200+i,batter:'Gill',outcome:4}))
  const call=provider({OPENROUTER_API_KEY:'mock',OPENROUTER_MODEL:'liquid/lfm-3-1.7b:free'},async(_,opts)=>{
    const {response_format,messages}=JSON.parse(opts.body)
    const schema=response_format.json_schema.schema
    assert.equal(schema.properties.styles.minItems,6)
    assert.equal(schema.properties.styles.maxItems,6)
    const hasInsight=!!JSON.parse(messages[1].content).insights
    assert.deepEqual(schema.required,hasInsight?['styles','insight']:['styles'])
    return success(JSON.stringify({styles:[0,'1',2,0,2,1],...(hasInsight?{insight:1}:{})}))
  })
  let insight
  const texts=await batchLines(balls,call,['first','second'],v=>insight=v)
  assert.equal(insight,'second')
  assert.equal(texts.length,6)
  assert.equal(texts[1],'Gill · A boundary for four!')
  assert.deepEqual(await batchLines(balls,call),texts)
})
test('batch diagnostics describe invalid replies without printing model text',async()=>{
  const {batchLines}=await import('../server/src/highlights.js')
  const balls=[{seq:14,outcome:1},{seq:15,outcome:4}]
  for(const [reply,why] of [['secret',/expected a JSON/],['{"styles":[0]}',/expected 2 styles/],
    ['{"styles":[1,"secret"]}',/invalid style at ball 2/],['{"styles":[1,4]}',/invalid style/]]){
    let issue
    assert.deepEqual(await batchLines(balls,async()=>reply,[],undefined,v=>issue=v),[])
    assert.match(issue,why)
    assert.doesNotMatch(issue,/secret/)
  }
})
