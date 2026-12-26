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
