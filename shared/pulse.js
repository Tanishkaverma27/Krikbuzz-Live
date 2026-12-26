import {deliveryRuns,names} from './facts.js'
import {figures,bowler} from './stats.js'

// History is chronological. Compare up to five overs of form to the chase or first-innings benchmark.
export function pulse(history){
  const b=history.at(-1)
  const recent=[]
  for(let i=history.length-1;i>=0;i--){
    const x=history[i]
    if(x.game!==b.game||x.innings!==b.innings||x.over<=b.over-5) break
    recent.push(x)
  }
  const runs=recent.reduce((sum,x)=>sum+deliveryRuns(x),0)
  const outs=recent.filter(x=>x.outcome==='W').length
  const legal=recent.filter(x=>!['Nb','Wd'].includes(x.outcome)).length
  const required=b.target&&!b.ended?(b.target-b.runs)*6/(120-b.legal):null
  const rate=legal?runs*6/legal:0
  const delta=rate-(required??9)
  const share=Math.round(50+Math.max(-45,Math.min(45,(delta*5-outs*6)*Math.min(1,legal/12))))
  const span=recent[0].over-recent.at(-1).over+1
  const chase=required!=null
  const options=[
    b.team+' scored '+runs+' and lost '+outs+' in '+legal+' legal balls.',
    'Recent scoring rate '+rate.toFixed(2)+' per over, '+(chase?'required rate '+required.toFixed(2):'innings rate '+b.runRate.toFixed(2))+'.',
    (chase?'The chase is '+(delta>=0?'on or above':'below')+' the required pace.':'Scoring is '+(delta>=0?'at or above':'below')+' the nine-run benchmark.')
  ]
  return {share,span,runs,outs,legal,rate,required,options}
}

export function crease(balls){
  const b=balls.at(-1)
  if(b.ended)return null
  const {bat,bowl}=figures(balls)
  const current=bowler({team:b.team,over:Math.floor(b.legal/6)+1})
  const pair=b.pair.map(i=>{
    const name=names[b.team][i]
    return bat.find(x=>x.name===name)??{name,r:0,b:0}
  })
  return {pair,attack:bowl.find(x=>x.name===current)??{name:current,w:0,r:0,b:0}}
}

export function countdown(b){
  if(!b.next)return 'Final over in progress'
  const left=b.over*6-b.legal
  if(!left||b.ended)return 'Locks on the next delivery'
  return left+' legal '+(left===1?'ball':'balls')+' left in this over'
}
