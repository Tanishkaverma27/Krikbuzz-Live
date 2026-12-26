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
test('each repeated outcome gets its own verified choice in a batch',{timeout:4000},async t=>{
  const calls=[]
  const f=await fixture(t,async(_,data)=>{
    calls.push(data)
    if(!data.deliveries) return 'Head · Six!'
    return JSON.stringify(Object.fromEntries(data.deliveries.map((b,i)=>[b.seq,i%3])))
  })
  const ready=new Promise(resolve=>f.socket.on('message',m=>{
    if(JSON.parse(m).seq===7&&JSON.parse(m).type==='commentary')resolve()
  }))
  for(const n of [6,6,6,1,6,6,6]) await f.tick(n)
  await ready
  assert.equal(calls.length,2)
  assert.deepEqual(calls[1].deliveries.map(b=>b.seq),[2,3,4,5,6,7])
  assert.ok(f.store.history.every(b=>b.ai))
  assert.equal(f.store.history[2].commentary,'Head · Six runs!')
  assert.equal(f.store.history[4].commentary,'Marsh · Six!')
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

test('invalid AI indices cannot insert a fabricated score or stale name',async t=>{
  const {batchLines}=await import('../server/src/highlights.js')
  const texts=await batchLines([{seq:1,batter:'Marsh',outcome:6},{seq:2,batter:'Head',outcome:4}],
    async()=>JSON.stringify({1:'Someone scored 999',2:1}))
  assert.deepEqual(texts,[undefined,'Head · A boundary for four!'])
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

test('expanded answers handle boundaries, strike, extras, wickets and a chase',async t=>{
  const f=await fixture(t,null)
  for(const n of [6,4,'Wd',1,'W',2,0,4]) await f.tick(n)
  const check=async(q,re)=>assert.match((await f.ask(q)).answer,re)
  await check('Who is currently on strike?',/Head is on strike/)
  await check('How many runs were scored in the last over?',/produced 14 runs/)
  await check('Who has hit the most sixes?',/Head \(1\)/)
  await check('Which bowler has taken the most wickets?',/Bumrah \(1\)/)
  await check('What is the current partnership?',/added 6 runs/)
  await check('How many balls are remaining?',/113 legal balls/)
  await check('Required run rate?',/not been set/)
  for(let i=0;i<9;i++) await f.tick('W')
  await f.tick('Wd')
  await check('What is the required run rate?',/0.90 runs per over/)
  await check('Last over?',/No completed over/)
  await check('Who will win tomorrow?',/only answer/)
})

test('innings summary ranks three distinct verified facts and survives restart',{timeout:5000},async t=>{
  const f=await fixture(t,async(_,data)=>data.facts?'{"headline":1,"highlights":[3,2,0]}':'invalid')
  const ready=new Promise(resolve=>f.socket.on('message',m=>{
    const e=JSON.parse(m)
    if(e.type==='summary')resolve(e.item)
  }))
  for(const x of [6,4,...Array(10).fill('W')]) await f.tick(x)
  const item=await ready
  assert.equal(item.ai,true)
  assert.match(item.headline,/India need 11/)
  assert.equal(item.highlights.length,3)
  assert.match(item.highlights[0],/2/)
  await new Promise(resolve=>setTimeout(resolve,40))
  assert.deepEqual((await openStore('',f.dir)).history.at(-1).summary,item)
  const {recap}=await import('../server/src/highlights.js')
  const fallback=await recap(f.store.history,async()=>'{"headline":0,"highlights":[1,1,999]}')
  assert.equal(fallback.ai,false)
  assert.equal(fallback.highlights.length,3)
})

test('guest questions are limited separately from authenticated fan questions',async t=>{
  const f=await fixture(t,null)
  await f.tick(4)
  for(let i=0;i<10;i++) assert.match((await f.ask('Score?')).answer,/4\/0/)
  assert.match((await f.ask('Score?')).error,/Try again/)
  await f.login()
  assert.match((await f.ask('Score?')).answer,/4\/0/)
})

test('earlier batters include non-strikers and exclude unplayed batters and past games',async t=>{
  const f=await fixture(t,null)
  await f.tick(4)
  await f.tick('W')
  const reply=await f.ask('who has played earlier')
  assert.match(reply.answer,/Australia batted first.*Head \(4\), Marsh \(0\), Smith \(0\)/)
  assert.doesNotMatch(reply.answer,/Maxwell|India/)
  assert.match((await f.ask('Who got out last?')).answer,/Head.*4\/1/)
  for(let i=0;i<9;i++)await f.tick('W')
  await f.tick(1)
  const both=await f.ask('Who was batting earlier?')
  assert.match(both.answer,/Australia.*India.*Gill \(1\), Sharma \(0\)/)
  assert.doesNotMatch(both.answer,/undefined|Kohli/)
  await f.tick(6)
  await f.tick(0)
  assert.doesNotMatch((await f.ask('Who has batted so far?')).answer,/India|Smith/)
  assert.match((await f.ask('Who played first?')).answer,/Australia/)
  assert.match((await f.ask('Who played earlier yesterday?')).answer,/only answer/)
})

test('field questions follow the live pair and bowling changes across innings',async t=>{
  const f=await fixture(t,null)
  await f.tick(1)
  for(const q of ['who is on feild?', 'who is on field?', 'Who’s on the field right now?']){
    assert.match((await f.ask(q)).answer,/Marsh is on strike.*Head.*India are fielding.*Bumrah/)
  }
  for(const x of [0,0,0,0,'Wd','Nb']) await f.tick(x)
  assert.match((await f.ask('Who is bowling?')).answer,/Bumrah/)
  await f.tick(0)
  assert.match((await f.ask('Which players are on the pitch?')).answer,/Head is on strike.*Marsh.*Siraj/)
  for(let i=0;i<10;i++) await f.tick('W')
  assert.match((await f.ask('Who is on the field?')).answer,/innings has ended/)
  await f.tick(0)
  assert.match((await f.ask('Who is fielding?')).answer,/Gill is on strike.*Sharma.*Australia are fielding.*Starc/)
  for(const q of ['Who is on the field tomorrow?', 'Who is at slip?']) assert.match((await f.ask(q)).answer,/I can only/)
})

test('local idle simulator keeps scoring and resumes AI on the next watched ball',async t=>{
  const history=[]
  let calls=0
  const {server,tick}=createHub({history,save:async()=>{}},async()=>{calls++;return 'invalid'},{pauseWhenEmpty:true})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  for(let i=0;i<10;i++)await tick('W')
  assert.equal(calls,0)
  assert.equal(history.length,10)
  assert.ok(history.at(-1).commentary)
  const ws=new WebSocket('ws://127.0.0.1:'+server.address().port+'/ws?matchId=demo')
  t.after(()=>ws.terminate())
  await once(ws,'open')
  await tick(0)
  assert.equal(calls,1)
  await tick(1)
  assert.equal(calls,3) // Winning run triggers both commentary and the innings recap.
})
