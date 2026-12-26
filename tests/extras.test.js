import {test} from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import express from 'express'
import {deliver} from '../server/src/score.js'
import {players} from '../server/src/match.js'
import {nextOver} from '../server/src/fans.js'
import {pulse,crease,countdown} from '../shared/pulse.js'
import {alerts} from '../server/src/alerts.js'
import {createHub} from '../server/src/hub.js'
import {batchLines} from '../server/src/highlights.js'

function innings(outcomes){
  const balls=[]
  for(const x of outcomes){
    const prev=balls.at(-1)
    const b=players(deliver(prev,x),prev)
    b.next=nextOver(b)
    balls.push(b)
  }
  return balls
}
test('crease tracks new batters, overs, extras and the next bowler',()=>{
  const balls=innings([1,'Wd','Nb','W',0,0,4,0])
  assert.match(countdown(balls[2]),/^5 legal/)
  assert.match(countdown(balls[6]),/^1 legal ball left/)
  assert.match(countdown(balls[7]),/next delivery/)
  assert.equal(crease(balls.slice(0,4)).pair[0].name,'Smith')
  assert.equal(crease(balls).attack.name,'Siraj')
  assert.equal(crease(innings(Array(10).fill('W'))),null)
})
test('momentum includes five overs, caps extreme rates and discards invented insights',async()=>{
  const balls=innings([...Array(6).fill(0),...Array(30).fill(6)])
  const m=pulse(balls)
  assert.equal(m.runs,180)
  assert.equal(m.share,95)
  let pick
  await batchLines(balls.slice(-2),async()=>'{"insight":"999"}',m.options,x=>pick=x)
  assert.equal(pick,undefined)
  await batchLines(balls.slice(-2),async()=>'{"insight":1}',m.options,x=>pick=x)
  assert.equal(pick,m.options[1])
})
test('new game resets match standings only',async t=>{
  const picks=[1,2].map(game=>({userId:'a',name:'Fan',game,innings:1,over:1,bucket:'0-5'}))
  const {server,tick}=createHub({history:[],picks,save:async()=>{}},null)
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const board=async()=>await (await fetch('http://127.0.0.1:'+server.address().port+'/api/matches/demo/leaderboard')).json()
  for(let i=0;i<10;i++)await tick('W')
  await tick(1)
  await tick(0)
  const first=await board()
  assert.equal(first.leaderboard[0].points,10)
  assert.deepEqual(first.matchBoard,[])
  for(let i=0;i<5;i++)await tick(0)
  const next=await board()
  assert.equal(next.matchBoard[0].points,10)
  assert.equal(next.leaderboard[0].points,20)
})
test('wicket notifications require opt-in, reject unknown push services and end with match',async t=>{
  const app=express()
  app.use(express.json())
  const sent=[]
  const ball={game:1,innings:2,outcome:'W',team:'IND',runs:50,wickets:4,batter:'Iyer',overs:'8.1',seq:80}
  const notify=alerts(app,(req,res,next)=>{req.user={id:'fan'};next()},[ball],async(_,payload)=>sent.push(JSON.parse(payload)))
  const server=app.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const post=endpoint=>fetch('http://127.0.0.1:'+server.address().port+'/api/matches/demo/alerts',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({game:1,subscription:{endpoint,keys:{p256dh:'a'.repeat(87),auth:'b'.repeat(22)}}})})
  notify(ball)
  assert.equal((await post('https://example.org/push')).status,400)
  assert.equal((await post('https://fcm.googleapis.com/fake')).status,200)
  notify({...ball,outcome:4})
  notify({...ball,ended:true})
  notify(ball)
  await Promise.resolve()
  assert.equal(sent.length,1)
  assert.match(sent[0].body,/Iyer/)
})
