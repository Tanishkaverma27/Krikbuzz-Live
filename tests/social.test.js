import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {WebSocket} from 'ws'
import {createHub} from '../server/src/hub.js'
import {openStore} from '../server/src/store.js'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'

async function fixture(t,model){
  const dir=await mkdtemp(tmpdir()+'/fans-')
  const store=await openStore('',dir)
  const {server,tick}=createHub(store,model)
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const host='127.0.0.1:'+server.address().port
  const socket=new WebSocket('ws://'+host+'/ws?matchId=demo&updates=1')
  t.after(async()=>{socket.terminate();server.close();await rm(dir,{recursive:true})})
  await once(socket,'open')
  let token=''
  const post=(path,data)=>fetch('http://'+host+'/api/'+path,{method:'POST',
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(data)})
  const login=async()=>{
    token=(await (await post('auth/signup',{name:'Fan',email:'fan@example.org',password:'cricket-test'})).json()).token
  }
  return {tick,socket,dir,store,login,chat:text=>post('matches/demo/chat',{text}),
    ask:async question=>(await post('matches/demo/ask',{question})).json()}
}

test('moderation, persistence, delivery and five attempts per ten seconds',{timeout:6000},async t=>{
  const f=await fixture(t,async(_,data)=>data.text==='taunt'?'BLOCK':'ALLOW')
  assert.equal((await f.chat('hello')).status,401)
  await f.login()
  assert.equal((await f.chat('taunt')).status,422)
  const incoming=once(f.socket,'message')
  assert.equal((await f.chat('great shot')).status,200)
  assert.equal(JSON.parse((await incoming)[0]).message.text,'great shot')
  for(let i=0;i<3;i++) assert.equal((await f.chat('nice')).status,200)
  assert.equal((await f.chat('sixth')).status,429)
  assert.equal((await openStore('',f.dir)).chat.length,4)
})
test('AI cannot invent a score, extras stay off the bat and unsupported topics are refused',async t=>{
  const f=await fixture(t,async()=> 'Someone scored 999')
  for(const outcome of [4,1,2,'Wd','Nb','W']) await f.tick(outcome)
  assert.match((await f.ask('Who is the top scorer?')).answer,/Head leads this game with 5 runs/)
  assert.match((await f.ask('What is the score?')).answer,/9\/1/)
  assert.match((await f.ask('What is the IPL salary of Kohli?')).answer,/only answer/)
  assert.equal(f.store.history.at(-1).ai,false)
  await f.login()
  assert.equal((await f.chat('Hello')).status,503)
})
test('a slow model does not hold back ball events',{timeout:4000},async t=>{
  let release
  const f=await fixture(t,()=>new Promise(resolve=>{release=resolve}))
  const incoming=once(f.socket,'message')
  await f.tick(6)
  assert.equal(JSON.parse((await incoming)[0]).outcome,6)
  const line=once(f.socket,'message')
  release('Head · Six!')
  assert.equal(JSON.parse((await line)[0]).ai,true)
})

test('match identity handles the original typo and both innings but refuses future fixtures',async t=>{
  const f=await fixture(t,null)
  await f.tick(4)
  for(const q of ['which match is happing','Which match is happening right now?', 'Who’s playing?', 'Which teams are playing?']){
    assert.match((await f.ask(q)).answer,/India vs Australia.*Australia are batting.*4\/0/)
  }
  for(let i=0;i<10;i++) await f.tick('W')
  await f.tick(1)
  assert.match((await f.ask('Who is batting?')).answer,/India are batting.*1\/0/)
  assert.match((await f.ask('Who is playing tomorrow?')).answer,/only answer/)
})

test('batting reply follows strike changes without another model call',async t=>{
  const {matchFact}=await import('../shared/facts.js')
  const f=await fixture(t,null)
  await f.tick(1)
  const reply=await f.ask('Who is batting?')
  assert.match(reply.answer,/Marsh is on strike with Head/)
  await f.tick(1)
  assert.match(matchFact(f.store.history,reply.intent),/2\/0 after 0.2 overs. Head is on strike with Marsh/)
  await f.tick('W')
  assert.match(matchFact(f.store.history,reply.intent),/Smith is on strike with Marsh/)
})

test('chat retries a transient error and accepts only unambiguous decisions',async t=>{
  let calls=0
  const f=await fixture(t,async()=>{
    calls++
    if(calls===1) throw Object.assign(new Error(),{status:503})
    if(calls===2) return ' **Allow**. '
    if(calls===3) return 'block.'
    return 'ALLOW or BLOCK'
  })
  await f.login()
  assert.equal((await f.chat('helo')).status,200)
  assert.equal((await f.chat('taunt')).status,422)
  assert.equal((await f.chat('unclear')).status,503)
  assert.equal(f.store.chat.length,1)
})
test('quota errors hold free text and do not retry',async t=>{
  let calls=0
  const f=await fixture(t,async()=>{calls++;throw Object.assign(new Error(),{status:429})})
  await f.login()
  const r=await f.chat('Can we chase this total?')
  assert.equal(r.status,503)
  assert.match((await r.json()).error,/quota/)
  assert.equal(calls,1)
  assert.equal(f.store.chat.length,0)
})
test('identical events reuse a verified commentary line',async t=>{
  let calls=0
  const f=await fixture(t,async()=>{calls++;return 'Head · Six!'})
  for(let i=0;i<2;i++){
    const ready=new Promise(resolve=>f.socket.on('message',m=>{
      if(JSON.parse(m).type==='commentary')resolve()
    }))
    await f.tick(6)
    await ready
  }
  assert.equal(calls,1)
})

test('previously approved free text still works after a quota error',async t=>{
  let calls=0
  const f=await fixture(t,async()=>{
    if(++calls===1) return 'ALLOW'
    throw Object.assign(new Error(),{status:429,retryMs:120000})
  })
  await f.login()
  assert.equal((await f.chat('heloo')).status,200)
  const limited=await f.chat('Nice hit')
  assert.equal(limited.status,503)
  assert.ok(Number(limited.headers.get('retry-after'))>110)
  assert.equal((await f.chat('heloo')).status,200)
  assert.equal((await f.chat('heloo other text')).status,503)
  assert.equal((await f.chat('idiot')).status,422)
  await f.tick(4)
  assert.match((await f.ask('Score?')).answer,/4\/0/)
  assert.equal(calls,2)
  assert.equal(f.store.chat.length,2)
})

test('commentary budget reuses the outcome for a different batter without stale names',{timeout:5000},async t=>{
  let calls=0
  const f=await fixture(t,async()=>{calls++;return 'Head · Six!'})
  function wait(seq){
    return new Promise(resolve=>f.socket.on('message',m=>{
      const evt=JSON.parse(m)
      if(evt.type==='commentary'&&evt.seq===seq) resolve(evt.text)
    }))
  }
  const first=wait(1)
  await f.tick(6)
  await first
  await f.tick(1)
  const second=wait(3)
  await f.tick(6)
  assert.equal(await second,'Marsh · Six!')
  assert.equal(calls,1)
})

test('provider 429 allows only server presets during cooldown and preserves the fan rate limit',async t=>{
  let calls=0
  const f=await fixture(t,async()=>{calls++;throw Object.assign(new Error(),{status:429})})
  await f.login()
  const incoming=once(f.socket,'message')
  const result=await (await f.chat('hii')).json()
  assert.equal(result.cooldown,false)
  assert.equal(result.message.text,'Hi!')
  assert.equal(JSON.parse((await incoming)[0]).message.reaction,true)
  const held=await f.chat('hii other text')
  assert.equal(held.status,503)
  assert.equal((await held.json()).cooldown,true)
  assert.equal((await f.chat('hii idiot')).status,422)
  assert.equal((await f.chat('Great shot!')).status,200)
  assert.equal((await f.chat('hii\u200b')).status,503)
  assert.equal((await f.chat('Hi!')).status,429)
  assert.equal(calls,1)
  assert.deepEqual((await openStore('',f.dir)).chat.map(m=>m.text),['Hi!','Great shot!'])
})

test('an explicit moderator block takes precedence over a greeting',async t=>{
  const f=await fixture(t,async()=> 'BLOCK')
  await f.login()
  assert.equal((await f.chat('hii')).status,422)
  assert.equal(f.store.chat.length,0)
})
