import {provider,moderate} from './social.js'
import {answer,commentary} from './match.js'

async function check(){
  const call=provider()
  if(!call) throw Error('Set LLM_URL, LLM_MODEL and LLM_API_KEY in .env first.')
  let error
  async function model(...args){
    try{return await call(...args)}
    catch(e){error=e; throw e}
  }
  const ball={batter:'Gill',game:1,innings:2,team:'IND',outcome:4,seq:1}
  const tests=[
    ['Commentary',async()=> (await commentary(ball,model)).ai],
    ['Scorecard Q&A',async()=> (await answer([ball],'Who is the top scorer?',model)).source==='AI assisted'],
    ['Friendly chat',async()=> (await moderate(model,'Great boundary!'))==='ALLOW'],
    ['Abusive chat',async()=> (await moderate(model,'You are a pathetic idiot!'))==='BLOCK']
  ]
  for(const [label,run] of tests){
    const ok=await run()
    if(error) throw error
    if(!ok) throw Error(label+' returned an unexpected response.')
    console.log('PASS',label)
  }
}
check().catch(e=>{
  const message=e.name==='TimeoutError'?'Request timed out.':e.message
  console.error('AI check failed.',message)
  process.exitCode=1
})
