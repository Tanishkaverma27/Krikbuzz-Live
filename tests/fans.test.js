import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {createHub} from '../server/src/hub.js'
import {points} from '../server/src/fans.js'
import {WebSocket} from 'ws'

test('bucket boundaries',()=>{
  assert.deepEqual([5,6,10,11].map(n=>points('0-5',n)),[10,3,3,0])
  assert.deepEqual([5,6,10,11].map(n=>points('11+',n)),[0,3,3,10])
})
test('fan roles, login, race protection, wide lock and live settlement',{timeout:10000},async t=>{
  const store={history:[],users:[],picks:[],save:async()=>{}}
  const {server,tick}=createHub(store)
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const host='127.0.0.1:'+server.address().port
  const socket=new WebSocket('ws://'+host+'/ws?matchId=demo&updates=1')
  t.after(()=>{socket.terminate();server.close()})
  await once(socket,'open')
  const board=new Promise(resolve=>socket.on('message',m=>{
    const evt=JSON.parse(m)
    if(evt.type==='leaderboard') resolve(evt.leaderboard)
  }))
  const post=(path,data,token)=>fetch('http://'+host+'/api/'+path,{method:'POST',
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(data)})
  const fan={email:'test@example.org',name:'Test',password:'Sample!2098',role:'admin'}
  const signup=await (await post('auth/signup',fan)).json()
  assert.equal(signup.user.role,'fan')
  assert.equal((await post('auth/login',{...fan,password:'wrong-pass'})).status,401)
  const {token}=await (await post('auth/login',fan)).json()
  const predict='matches/demo/predictions'
  const body={innings:1,over:1,bucket:'6-10'}
  assert.equal((await post(predict,body)).status,401)
  assert.equal((await post('matches/demo/simulate',{},token)).status,403)
  const results=await Promise.all([post(predict,body,token),post(predict,body,token)])
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409])
  await tick('Wd')
  assert.equal((await (await post(predict,body,token)).json()).error,'Prediction window closed. Check the next over.')
  for(const n of [1,1,1,1,1,0]) await tick(n)
  assert.equal((await board)[0].points,10)
  assert.equal((await post(predict,{...body,over:2},token)).status,200)
  await post('auth/logout',{},token)
  assert.equal((await post(predict,body,token)).status,401)
  store.users[0].role='admin'
  const admin=await (await post('auth/login',fan)).json()
  assert.equal((await post('matches/demo/simulate',{},admin.token)).status,200)
})

test('an in-flight write locks the over starting now but permits the next pick mid-over',async t=>{
  let release
  const {server,tick}=createHub({history:[],save:()=>new Promise(resolve=>{release=resolve})},null)
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const post=(path,body,token)=>fetch('http://127.0.0.1:'+server.address().port+'/api/'+path,{
    method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body)})
  const {token}=await (await post('auth/signup',{name:'Tester',email:'testing@example.org',password:'sample12345'})).json()
  const predict=over=>post('matches/demo/predictions',{innings:1,over,bucket:'6-10'},token)
  const first=tick('Wd')
  assert.equal((await predict(1)).status,409)
  release()
  await first
  const second=tick(1)
  assert.equal((await predict(2)).status,200)
  release()
  await second
})

test('profile isolates users and counts only completed overs for accuracy',async t=>{
  const {server,tick}=createHub({history:[],users:[],picks:[],save:async()=>{}},null)
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const base='http://127.0.0.1:'+server.address().port+'/api/'
  const call=(path,token,body)=>fetch(base+path,{headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
    method:body?'POST':'GET',body:JSON.stringify(body)})
  const signup=async name=>(await (await call('auth/signup','',{email:name+'@example.org',password:'onlyatest',name})).json()).token
  const a=await signup('A'),b=await signup('B')
  const me=token=>call('matches/demo/me',token)
  const pick=(over,bucket)=>call('matches/demo/predictions',a,{innings:1,over,bucket})
  assert.equal((await fetch(base+'matches/demo/me')).status,401)
  await pick(1,'6-10')
  const pending=await (await me(a)).json()
  assert.equal(pending.stats.accuracy,null)
  assert.equal(pending.predictions[0].points,null)
  for(const x of ['Wd',1,1,1,1,1,0]) await tick(x)
  await pick(2,'0-5')
  for(let i=0;i<6;i++) await tick(1)
  await pick(3,'11+')
  const data=await (await me(a)).json()
  assert.deepEqual(data.stats,{points:13,rank:1,correct:1,total:3,settled:2,accuracy:50})
  assert.deepEqual(data.predictions.map(x=>x.points),[null,3,10])
  assert.deepEqual((await (await me(b)).json()).predictions,[])
  await call('auth/logout',a,{})
  assert.equal((await me(a)).status,401)
})
