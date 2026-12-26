import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {WebSocket} from 'ws'
import {createHub} from '../server/src/hub.js'
import {deliver} from '../server/src/score.js'
import {openStore} from '../server/src/store.js'

test('extras, over rollover, chase and game reset',()=>{
  let b
  for(const x of ['Wd','Nb',1,2,0,0,0,1]) b=deliver(b,x)
  assert.deepEqual([b.overs,b.runRate,b.runs],['1.0',6,6])
  for(let i=0;i<10;i++) b=deliver(b,'W')
  b=deliver(b,6)
  assert.equal(b.target,7)
  b=deliver(b,'Wd')
  assert.equal(b.ended,true)
  b=deliver(b,0)
  assert.deepEqual([b.game,b.innings,b.seq],[2,1,21])
})
test('history persists after reopening',async t=>{
  const dir=await mkdtemp(tmpdir()+'/krik-')
  t.after(()=>rm(dir,{recursive:true}))
  const ball=deliver(null,4)
  await (await openStore('',dir)).save(ball)
  assert.deepEqual((await openStore('',dir)).history,[ball])
})
test('HTTP and 50 subscribers receive ordered replay followed by live balls',{timeout:8000},async t=>{
  const {server,tick}=createHub({history:[],save:async()=>{}})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const host='127.0.0.1:'+server.address().port
  const get=async path=>(await fetch('http://'+host+'/api/'+path)).json()
  const sockets=[]
  t.after(()=>{sockets.forEach(s=>s.terminate());server.close()})
  for(const n of [1,2,4]) await tick(n)
  assert.deepEqual(await get('health'),{status:'ok'})
  assert.equal((await get('matches')).matches[0].id,'demo')
  assert.deepEqual((await get('matches/demo/balls?since=1')).balls.map(b=>b.seq),[2,3])
  const received=Array.from({length:50},()=>{
    const s=new WebSocket('ws://'+host+'/ws?matchId=demo&since=1')
    sockets.push(s)
    const seq=[]
    return new Promise(resolve=>s.on('message',data=>{
      const ball=JSON.parse(data)
      if(ball.type==='ball') seq.push(ball.seq)
      if(seq.length===4) resolve(seq)
    }))
  })
  await Promise.all(sockets.map(s=>once(s,'open')))
  const start=performance.now()
  await tick(6)
  await tick(0)
  for(const order of await Promise.all(received)) assert.deepEqual(order,[2,3,4,5])
  const ms=performance.now()-start
  t.diagnostic('Local fan-out for two balls (ms): '+ms.toFixed(1))
  assert.ok(ms<1000)
})

test('first visit takes current game only and explicit reconnect replays across game boundary',async t=>{
  const {server,tick}=createHub({history:[],save:async()=>{}},null)
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const sockets=[]
  t.after(()=>{sockets.forEach(s=>s.terminate());server.close()})
  for(let i=0;i<10;i++)await tick('W')
  await tick(1)
  await tick(4)
  function connect(suffix){
    const s=new WebSocket('ws://127.0.0.1:'+server.address().port+'/ws?matchId=demo&updates=1&initial=current'+suffix)
    sockets.push(s)
    return s
  }
  const first=connect('')
  const data=JSON.parse((await once(first,'message'))[0])
  assert.equal(data.type,'snapshot')
  assert.deepEqual(data.initial.map(x=>x.seq),[12])
  const live=once(first,'message')
  await tick(1)
  assert.equal(JSON.parse((await live)[0]).seq,13)
  const reconnect=connect('&since=10')
  const seq=[]
  await new Promise(resolve=>reconnect.on('message',raw=>{
    const e=JSON.parse(raw)
    if(e.type==='ball')seq.push(e.seq)
    if(e.type==='snapshot')resolve()
  }))
  assert.deepEqual(seq,[11,12,13])
})
