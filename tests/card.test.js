import {test} from 'node:test'
import assert from 'node:assert/strict'
import {figures,overs} from '../client/src/stats.js'
import {players} from '../server/src/match.js'
import {deliver} from '../server/src/score.js'

test('scorecard reconciles bowling, strike, wickets and extras',()=>{
  const balls=[]
  for(const x of [4,1,'Wd','Nb',6,'W',2,0,1]){
    const prev=balls.at(-1)
    balls.push(players(deliver(prev,x),prev))
  }
  const {bat,bowl,extras}=figures(balls)
  assert.equal(bat[0].r,6)
  assert.equal(bat[1].s,1)
  assert.equal(extras,2)
  assert.equal(bowl.length,2)
  assert.equal(bowl[0].w,1)
  assert.equal(overs(bowl[0].b),'1.0')
  assert.equal(bowl.reduce((sum,x)=>sum+x.r,0),balls.at(-1).runs)
  assert.equal(bat.reduce((sum,x)=>sum+x.r,extras),balls.at(-1).runs)
})
