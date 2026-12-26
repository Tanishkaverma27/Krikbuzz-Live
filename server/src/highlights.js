import {deliveryRuns,lines} from '../../shared/facts.js'
import {figures} from '../../shared/stats.js'

function parse(value){
  try{return JSON.parse(value.trim().replace(/^```(?:json)?\s*|\s*```$/gi,''))}
  catch{return null}
}

// The model chooses a separate verified line for each delivery. Never display free-form numbers.
export async function batchLines(balls,model,analysis=[],select=()=>{},report=()=>{}){
  const deliveries=balls.map(({seq,batter,outcome,team,runs,wickets,overs})=>({
    seq,batter,outcome,options:[
      ...lines[outcome].map(line=>batter+' · '+line),
      team+' '+runs+'/'+wickets+' after '+overs+' overs — '+batter+' · '+lines[outcome][1]
    ]
  }))
  const result=parse(await model('Act as a cricket commentator. For each delivery choose the most engaging accurate commentary from its own options. Vary the wording. Return only a JSON object mapping each seq to its zero-based option index (0 to 3). If analysis is nonempty, include a key named insight with the index of the most informative supplied analysis (0 to 2).',{deliveries,analysis}))
  const reject=reason=>{report(reason);return []}
  if(!result||typeof result!=='object')return reject('expected a JSON object or array')
  const n=deliveries.length
  const index=v=>typeof v==='string'&&/^[0-3]$/.test(v)?Number(v):v
  const positional=Array.isArray(result)
  if(positional||Object.hasOwn(result,'styles')){
    const values=positional?result:result.styles
    if(!Array.isArray(values))return reject('styles must be an array')
    const extra=positional&&analysis.length&&values.length===n+1
    if(values.length!==n&&!extra)return reject('expected '+n+' styles, received '+values.length)
    const picks=values.slice(0,n).map(index)
    const bad=picks.findIndex((v,i)=>!Number.isInteger(v)||!deliveries[i].options[v])
    if(bad>=0)return reject('invalid style at ball '+(bad+1)+' (expected 0 to 3)')
    const insight=index(positional?values[n]:result.insight)
    if(Number.isInteger(insight)&&analysis[insight])select(analysis[insight])
    return picks.map((v,i)=>deliveries[i].options[v])
  }
  if(Number.isInteger(result.insight)&&analysis[result.insight])select(analysis[result.insight])
  const texts=deliveries.map(({seq,options})=>{
    const v=index(result[seq])
    return Number.isInteger(v)?options[v]:undefined
  })
  const count=texts.filter(Boolean).length
  if(count<n)report('valid sequence choices: '+count+' of '+n)
  return texts
}

export function recapData(history){
  const b=history.at(-1)
  const balls=[]
  for(let i=history.length-1;i>=0;i--){
    const x=history[i]
    if(x.game!==b.game||x.innings!==b.innings) break
    balls.push(x)
  }
  const {bat,bowl,extras}=figures(balls.reverse())
  const best=(rows,k)=>rows.reduce((a,c)=>c[k]>a[k]?c:a)
  const batter=best(bat,'r'),bowler=best(bowl,'w')
  const totals=new Map()
  for(const x of balls) totals.set(x.over,(totals.get(x.over)||0)+deliveryRuns(x))
  const [over,runs]=[...totals].sort((a,c)=>c[1]-a[1])[0]
  const score=b.team+' '+b.runs+'/'+b.wickets+' in '+b.overs+' overs'
  const result=!b.target?'India need '+(b.runs+1)+' to win':b.runs>=b.target?'India win':b.runs===b.target-1?'Match tied':'Australia win'
  const boundaries=bat.reduce((n,x)=>n+x.f+x.s,0)
  return {headlines:[score+' · '+result,result+' · '+score],facts:[
    batter.name+' scored '+batter.r+' from '+batter.b+' balls.',
    'Over '+over+' produced '+runs+' runs.',
    bowler.name+' took '+bowler.w+' for '+bowler.r+'.',
    'The innings included '+boundaries+' boundaries.',
    'Extras contributed '+extras+' runs.',
    'Run rate '+b.runRate.toFixed(2)+'.'
  ]}
}

export async function recap(history,model){
  const data=recapData(history)
  let pick
  if(model) try{
    pick=parse(await model('Summarise this innings by choosing a headline and ranking the three most significant distinct facts. Use zero-based indices. Return only JSON like {"headline":0,"highlights":[0,1,2]}.',data))
  }catch{/* preserve a scorecard recap during outages */}
  const ids=pick?.highlights
  const ai=[0,1].includes(pick?.headline)&&Array.isArray(ids)&&ids.length===3&&new Set(ids).size===3&&ids.every(i=>Number.isInteger(i)&&i>=0&&i<data.facts.length)
  return {headline:data.headlines[ai?pick.headline:0],highlights:(ai?ids:[0,1,2]).map(i=>data.facts[i]),ai}
}
