import {alerts} from './alerts.js'
import {social,provider} from './social.js'
import {players,describe} from './match.js'
import {installFans,nextOver} from './fans.js'
import express from 'express'
import {createServer} from 'node:http'
import {WebSocketServer,WebSocket} from 'ws'
import {deliver} from './score.js'

function cursor(value='0') {
  return /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : -1
}
export function createHub(store,model=provider(),{pauseWhenEmpty=false}={}) {
  const {history,save}=store
  const app = express()
  const server = createServer(app)
  const hub = new WebSocketServer({server,path:'/ws',maxPayload:4096})
  app.use(express.json({limit:'8kb'}))
  const {auth,onBall}=installFans(app,store,tick,broadcast,()=>writing)
  const room=social(app,store,broadcast,auth,model)
  const notify=alerts(app,auth,history)
  function broadcast(event){
    const data=JSON.stringify(event)
    for(const socket of hub.clients) if(socket.readyState===WebSocket.OPEN && socket.updates) socket.send(data)
  }
  app.get('/api/health',(_,res)=>res.json({status:'ok'}))
  app.get('/api/matches',(_,res)=>res.json({matches:[{id:'demo',latest:history.at(-1)}]}))
  app.get('/api/matches/demo/balls',(req,res)=>{
    const since = cursor(req.query.since)
    if (since<0) return res.sendStatus(400)
    res.json({balls:history.slice(since)})
  })
  // Hashed Vite assets are immutable. Keep the HTML and service worker revalidatable.
  app.get(/^\/assets\/[\w.-]+\.(js|css)$/, (req,res,next)=>{
    res.vary('Accept-Encoding')
    res.set('Cache-Control','public, max-age=31536000, immutable')
    if(req.acceptsEncodings('br','identity')!=='br') return next()
    res.sendFile(req.path.slice(1)+'.br',{
      root:'client/dist',headers:{'Content-Encoding':'br','Content-Type':req.path.endsWith('.js')?'text/javascript':'text/css'}
    },error=>{
      if(!error)return
      if(error.status!==404||res.headersSent)return next(error)
      res.removeHeader('Content-Encoding')
      next()
    })
  })
  app.use(express.static('client/dist'))
  const count=()=>Array.from(hub.clients).filter(s=>s.viewer&&s.readyState===WebSocket.OPEN).length
  const presence=()=>broadcast({type:'presence',viewers:count()})
  hub.on('connection',(socket,req)=>{
    socket.on('error',()=>socket.terminate())
    const query = new URL(req.url,'http://localhost').searchParams
    const since = cursor(query.get('since') ?? '0')
    if (query.get('matchId')!=='demo'||since<0) return socket.close(1008,'Invalid subscription')
    socket.viewer=true
    socket.once('close',presence)
    presence()
    socket.updates=query.get('updates')==='1'
    socket.after = since
    // Only first visits opt in. Explicit cursors always get full, ordered replay.
    if(socket.updates && !query.has('since') && query.get('initial')==='current'){
      const game=history.at(-1)?.game
      let start=history.length
      while(start>0&&history[start-1].game===game)start--
      room.snapshot(socket,count(),history.slice(start))
      return
    }
    for (let i=since;i<history.length;i++) socket.send(JSON.stringify(history[i]))
    if(socket.updates) room.snapshot(socket,count())
  })
  let writing=null
  async function tick(outcome) {
    if (writing) return
    try {
      const ball=players(deliver(history.at(-1),outcome),history.at(-1))
      ball.commentary=describe(ball)
      ball.ai=false
      ball.next=nextOver(ball)
      writing=ball
      await save(ball)
      history.push(ball)
      const message=JSON.stringify(ball)
      for (const socket of hub.clients) {
        if (socket.readyState===WebSocket.OPEN && ball.seq>socket.after) socket.send(message)
      }
      onBall(ball)
      notify(ball)
      void room.annotate(ball,pauseWhenEmpty&&count()===0).catch(()=>console.warn('Commentary processing failed for delivery #'+ball.seq))
    } finally { writing=null }
  }
  return {server,tick}
}
