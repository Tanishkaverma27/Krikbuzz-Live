// Keep credentials scoped to their own endpoint. Never log bodies or keys.
function client(url,key,model,groq,request){
  if(new URL(url).protocol!=='https:') throw Error('LLM_URL must use HTTPS')
  const liquid=model==='liquid/lfm-3-1.7b:free'
  return async (instruction,data)=>{
    // Keep the small fallback's task positional. Render all facts on the server.
    const liquidBatch=liquid && Array.isArray(data.deliveries)
    let response_format
    if(liquidBatch){
      const {deliveries,analysis}=data
      const outcomes=deliveries.map(d=>d.outcome)
      const properties={styles:{type:'array',items:{type:'integer',enum:[0,1,2,3]},
        minItems:outcomes.length,maxItems:outcomes.length}}
      instruction='Reply with one JSON object. Its "styles" array must contain exactly '+outcomes.length+
        ' integers in ball order, including repeated balls. Choose a style for each ball: 0 brief, 1 descriptive, 2 emphatic, 3 score update. Do not copy run totals.'
      data={outcomes}
      if(analysis?.length){
        instruction+=' Put the best insight index in a separate "insight" field (0 to '+(analysis.length-1)+').'
        data.insights=analysis
        properties.insight={type:'integer',enum:analysis.map((_,i)=>i)}
      }
      response_format={type:'json_schema',json_schema:{name:'commentary',strict:true,
        schema:{type:'object',properties,required:Object.keys(properties),additionalProperties:false}}}
    }
    const options=groq
      ? {max_completion_tokens:512,reasoning_effort:'low',include_reasoning:false}
      : liquidBatch?{max_tokens:4096,reasoning:{effort:'minimal'},response_format}
      : liquid?{max_tokens:2048}
      : {max_tokens:model.startsWith('gemini-')||model==='openrouter/free'||model.endsWith(':free')?512:80}
    const response=await request(url,{
      method:'POST',signal:AbortSignal.timeout(liquid?12000:4500),redirect:'error',
      headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
      body:JSON.stringify({model,...options,messages:[
        {role:'system',content:instruction},{role:'user',content:JSON.stringify(data)}
      ]})
    })
    const body=await response.json().catch(()=>null)
    const choice=body?.choices?.[0]
    const error=body?.error||choice?.error
    if(!response.ok||error){
      const code=Number(error?.code)
      const status=!response.ok?response.status:Number.isInteger(code)&&code>=400&&code<=599?code:502
      const retry=response.headers.get('retry-after')
      const retryMs=retry && /^\d+$/.test(retry)?Number(retry)*1000:Date.parse(retry)-Date.now()
      const detail=JSON.stringify(error||'')
      const limit=/rate.limited upstream/i.test(detail)?'upstream model limit':
        /per.?day|daily|free_model_daily_requests/i.test(detail)?'daily quota':/per.?minute/i.test(detail)?'minute limit':''
      throw Object.assign(Error('Provider HTTP '+status),{status,retryMs,limit})
    }
    if(choice?.finish_reason==='length'){
      const usage=body?.usage
      const count=n=>Number.isSafeInteger(n)&&n>=0?n:undefined
      throw Object.assign(Error('Output limit reached'),{code:'TRUNCATED',
        tokens:count(usage?.completion_tokens),reasoningTokens:count(usage?.completion_tokens_details?.reasoning_tokens)})
    }
    if(choice?.finish_reason==='error') throw Object.assign(Error('Generation failed'),{status:502})
    const content=choice?.message?.content
    if(typeof content!=='string'||!content.trim()) throw Object.assign(Error('Empty provider response'),{code:'EMPTY_RESPONSE'})
    return content.trim()
  }
}

export function failureLabel(e){
  if(e.status===429){
    const limit=['daily quota','minute limit','upstream model limit'].includes(e.limit)?e.limit:'rate or quota limit'
    return 'HTTP 429 ('+limit+')'
  }
  if(Number.isInteger(e.status))return 'HTTP '+e.status
  if(e.name==='TimeoutError')return 'request timed out'
  if(e.code==='TRUNCATED'){
    const detail=e.tokens===undefined?'':' ('+e.tokens+' completion tokens'+
      (e.reasoningTokens===undefined?'':', '+e.reasoningTokens+' reasoning')+')'
    return 'output token limit reached'+detail
  }
  if(e.code==='EMPTY_RESPONSE')return 'empty or invalid response'
  return 'connection or provider error'
}

export function provider(env=process.env,request=fetch,report=()=>{}){
  const {LLM_URL,LLM_MODEL,LLM_API_KEY,GROQ_API_KEY}=env
  const routes=[]
  if(LLM_URL&&LLM_MODEL&&LLM_API_KEY){
    routes.push({name:LLM_MODEL,label:'Primary AI',budget:env.LLM_COMMENTARY_LIMIT??400,call:client(LLM_URL,LLM_API_KEY,LLM_MODEL,false,request)})
  }
  if(GROQ_API_KEY){
    const model=env.GROQ_MODEL?.trim()||'openai/gpt-oss-20b'
    if(!['openai/gpt-oss-20b','openai/gpt-oss-120b'].includes(model)) throw Error('Unsupported GROQ_MODEL')
    routes.push({name:'Groq '+model,budget:env.GROQ_COMMENTARY_LIMIT??60,call:client('https://api.groq.com/openai/v1/chat/completions',
      GROQ_API_KEY,model,true,request)})
  }
  const key=env.OPENROUTER_API_KEY?.trim(), model=env.OPENROUTER_MODEL?.trim()
  if(Boolean(key)!==Boolean(model)) throw Error('Configure both OPENROUTER_API_KEY and OPENROUTER_MODEL')
  const backup=env.OPENROUTER_FALLBACK_MODEL?.trim()
  if(backup&&(!key||!backup.endsWith(':free')||backup===model))
    throw Error('OPENROUTER_FALLBACK_MODEL requires a distinct :free model and configured OpenRouter credentials')
  const routerBudget={}
  if(key){
    for(const id of [model,backup].filter(Boolean)){
      routes.push({name:'OpenRouter '+id,budget:env.OPENROUTER_COMMENTARY_LIMIT??0,meter:routerBudget,
        call:client('https://openrouter.ai/api/v1/chat/completions',key,id,false,request)})
    }
  }
  if(!routes.length) return null
  for(const route of routes){
    route.limit=Number(route.budget)
    if(!Number.isSafeInteger(route.limit)||route.limit<0) throw Error('Invalid commentary limit')
    route.meter??={}
    Object.assign(route.meter,{window:Date.now(),used:0})
  }
  return async (instruction,data,{background=false}={})=>{
    let failure
    const attempts=[]
    for(const route of routes){
      const remaining=route.until-Date.now()
      const label=route.label??route.name
      if(remaining>0){
        attempts.push(label+' on cooldown')
        failure??=Object.assign(Error('Cooldown'),{status:429,cooldown:true,retryMs:remaining})
        continue
      }
      const meter=route.meter
      if(background){
        if(Date.now()-meter.window>=86400000){meter.window=Date.now();meter.used=0;meter.warned=false}
        if(meter.used>=route.limit){
          if(!meter.warned){report(route.name,'background budget reached');meter.warned=true}
          continue
        }
        meter.used++
      }
      try{
        const result=await route.call(instruction,data)
        report(route.name,'responded')
        return result
      }catch(e){
        const reason=failureLabel(e)
        attempts.push(label+' '+reason)
        e.diagnostic=attempts.join(' · ')
        report(route.name,reason)
        if(e.status===429){
          const daily=e.limit==='daily quota'
          route.until=Date.now()+Math.max(60000,e.retryMs>0?e.retryMs:daily?900000:0)
          if(meter===routerBudget && (daily||e.limit==='minute limit')){
            for(const other of routes) if(other.meter===meter) other.until=Math.max(other.until||0,route.until)
          }
        }
        // Fail over on unavailable services only. Never override an explicit moderation decision.
        if(e.status!==429 && !(e.status>=500) && e.name!=='TimeoutError' && !(e instanceof TypeError) && e.code!=='EMPTY_RESPONSE' && e.code!=='TRUNCATED') throw e
        if(meter===routerBudget&&e.status!==429) route.until=Date.now()+30000
        failure=e
      }
    }
    if(background && routes.some(r=>r.meter.used>=r.limit && !(r.until>Date.now()))) return null
    if(routes.every(r=>r.until>Date.now())){
      failure.allCooling=true
      failure.retryMs=Math.min(...routes.map(r=>r.until))-Date.now()
    }
    failure.diagnostic=attempts.join(' · ')
    throw failure
  }
}
