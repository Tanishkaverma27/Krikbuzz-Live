import {setServers} from 'node:dns'
import {openStore} from './store.js'
import {createHub} from './hub.js'

async function start(){
  const uri=process.env.MONGODB_URI?.trim()
  const dns=process.env.KRIKBUZZ_DNS?.trim()
  if(!uri && process.env.NODE_ENV==='production'){
    throw Object.assign(new Error(),{code:'MISSING_MONGODB_URI'})
  }
  if(uri?.startsWith('mongodb+srv://') && dns){
    setServers(dns.split(',').map(s=>s.trim()))
    console.log('Using custom DNS for this Node process')
  }
  const store=await openStore(uri)
  const {server,tick}=createHub(store)
  server.on('error',fail)
  await tick()
  console.log(uri?'MongoDB connected · krikbuzz · first write confirmed':'Local JSONL storage · MongoDB not configured')
  const port=Number(process.env.PORT || 3000)
  server.listen(port,()=>{
    console.log('Krikbuzz Live on port',port)
    setInterval(()=>tick().catch(error=>{
      if(error.code===11000) fail(error)
      else console.error('Delivery write failed',error.code??error.name)
    }),2500)
  })
}

function fail(error){
  if(error.code===11000) console.error('Duplicate database key. Check that only one simulator is running.')
  else console.error('Startup failed:',error.code??error.name)
  process.exit(1)
}
start().catch(fail)
