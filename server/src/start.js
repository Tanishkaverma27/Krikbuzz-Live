import {openStore} from './store.js'
import {createHub} from './hub.js'
const {server,tick}=createHub(await openStore(process.env.MONGODB_URI))
await tick()
const port=Number(process.env.PORT || 3000)
server.listen(port,()=>console.log('Krikbuzz Live on port',port))
setInterval(()=>tick().catch(console.error),2500)
