import {failureLabel} from './providers.js'
import {provider,moderate} from './social.js'
import {batchLines,recap} from './highlights.js'
import {answer,commentary} from './match.js'

async function check(){
  const onlyRouter=process.argv.includes('--openrouter')
  const {OPENROUTER_API_KEY,OPENROUTER_MODEL,OPENROUTER_FALLBACK_MODEL}=process.env
  const quick=process.argv.includes('--quick')
  const batch=process.argv.includes('--batch')
  if(batch&&quick)throw Error('Choose either --quick or --batch')
  const fallback=process.argv.includes('--fallback')
  if(fallback&&(!OPENROUTER_API_KEY?.trim()||!OPENROUTER_FALLBACK_MODEL?.trim().endsWith(':free')))
    throw Error('Set an OpenRouter key and a :free fallback model before testing the fallback.')
  const env=fallback?{OPENROUTER_API_KEY,OPENROUTER_MODEL:OPENROUTER_FALLBACK_MODEL}:onlyRouter?{OPENROUTER_API_KEY,OPENROUTER_MODEL,OPENROUTER_FALLBACK_MODEL}:process.env
  const call=provider(env,fetch,(name,status)=>console.log('  '+name+' · '+status))
  if(!call&&onlyRouter) throw Error('Set OPENROUTER_API_KEY and OPENROUTER_MODEL in .env.')
  if(!call) throw Error('Configure LLM_URL, LLM_MODEL and LLM_API_KEY or GROQ_API_KEY or the OpenRouter key and model in .env.')
  let error,batchIssue
  async function model(...args){
    try{return await call(...args)}
    catch(e){error=e; throw e}
  }
  const ball={batter:'Gill',game:1,innings:2,team:'IND',outcome:4,seq:1}
  const sample=Array.from({length:6},(_,i)=>({...ball,seq:i+1,over:1,overs:i===5?'1.0':'0.'+(i+1),runs:(i+1)*4,wickets:0,runRate:24,target:24}))
  const tests=[
    ['Commentary',async()=> (await commentary(ball,model)).ai],
    ['Batch commentary',async()=> (await batchLines(sample,model,[],undefined,reason=>{batchIssue=reason})).filter(Boolean).length===sample.length],
    ['Innings highlights',async()=> (await recap(sample,model)).ai],
    ['Scorecard Q&A',async()=> (await answer([ball],'Who is the top scorer?',model)).source==='AI assisted'],
    ['Friendly chat',async()=> (await moderate(model,'Great boundary!'))==='ALLOW'],
    ['Abusive chat',async()=> (await moderate(model,'You are a pathetic idiot!'))==='BLOCK']
  ]
  const selected=batch?tests.slice(1,2):quick?tests.slice(0,1):tests
  for(const [label,run] of selected){
    batchIssue=null
    error=null
    const ok=await run().catch(()=>false)
    if(ok) console.log('PASS',label)
    else{
      process.exitCode=1
      const reason=error?.cooldown?'provider cooldown':error?failureLabel(error):batchIssue||'unexpected response'
      console.error('FAIL',label,reason)
      if(error?.allCooling||error?.status===429){
        if(selected.at(-1)[0]!==label)console.error('STOP No provider ready. Remaining checks skipped.')
        if(error.retryMs>0)console.error('Earliest suggested retry in seconds:',Math.ceil(error.retryMs/1000))
        break
      }
    }
  }
}
check().catch(e=>{
  const message=e.name==='TimeoutError'?'Request timed out.':e.message
  console.error('AI check failed.',message)
  process.exitCode=1
})
