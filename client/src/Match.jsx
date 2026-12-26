import {Alerts} from './Extras.jsx'
import {Users} from 'lucide-react'
import React,{useState} from 'react'
import {Radio,ChartNoAxesColumn,Target,MessagesSquare,Sparkles,AudioLines} from 'lucide-react'
import india from 'flag-icons/flags/4x3/in.svg'
import australia from 'flag-icons/flags/4x3/au.svg'
import {figures,overs,bowler} from './stats.js'

import {AccountMenu} from './Account.jsx'

const tabs=[['Live',Radio],['Scorecard',ChartNoAxesColumn],['Predict',Target],['Fan chat',MessagesSquare],['Ask AI',Sparkles]]
export function Header({page,go}){
  return <header className="top">
    <h1><img width="40" height="40" src="/mark.svg" alt=""/>Krikbuzz <span>Live</span></h1>
    <nav aria-label="Match centre">{tabs.map(([label,Icon])=>
      <button key={label} aria-current={page===label?'page':undefined} onClick={()=>go(label)}><Icon size={18}/>{label}</button>
    )}</nav><AccountMenu/>
  </header>
}
function Team({team,score}){
  return <div className="team">
    <img alt="" src={team==='IND'?india:australia}/>
    <strong>{score?score.runs+'/'+score.wickets:'–'}</strong>
    <b>{team}</b><span>{score?score.overs+' overs':'Yet to bat'}</span>
  </div>
}
export function Hero({feed,status,viewers}){
  const b=feed[0]
  const rival=b.team==='IND'?'AUS':'IND'
  const need=b.target-b.runs
  const left=120-b.legal
  const headline=b.innings===1?(b.ended?'India need '+(b.runs+1)+' to win':'Australia batting first'):
    !b.ended?'India need '+need+' from '+left+' balls':need<=0?'India win by '+(10-b.wickets)+' wickets':need===1?'Match tied':'Australia win by '+(need-1)+' runs'
  return <section className="hero" aria-label="Match score">
    <div className="meta"><b className={status==='Live'?'on':''} role="status">{status}</b>T20 · Demo {b.game} · Innings {b.innings}
      <div className="watch">{status==='Live'&&viewers!=null&&<span title="Connected viewing sessions"><Users size={15}/>{viewers} watching</span>}
        <Alerts key={b.game} game={b.game} live={status==='Live'&&!(b.innings===2&&b.ended)}/></div></div>
    <div className="duel"><Team team={b.team} score={b}/><Team team={rival} score={feed.find(x=>x.team===rival)}/></div>
    <h2>{headline}</h2>
    <div className="rates">Run rate <b>{b.runRate.toFixed(2)}</b>
      {b.target&&!b.ended&&<> · Required <b>{(need*6/left).toFixed(2)}</b></>}
      <span> · {new Date(b.time).toLocaleTimeString('en-IN',{hour12:false})}</span>
    </div>
  </section>
}
function Ball({b}){
  return <span className={'ball run'+b.outcome}>{b.outcome}</span>
}
export function Timeline({feed}){
  const b=feed[0]
  const recent=feed.filter(x=>x.innings===b.innings&&x.over===b.over).reverse()
  const total=recent.reduce((n,x)=>n+(x.outcome==='W'?0:typeof x.outcome==='number'?x.outcome:1),0)
  return <section className="panel strip"><b>Over {b.over}</b>
    <div>{recent.map(x=><Ball b={x} key={x.seq}/>)}</div><small>{total} runs</small></section>
}
export function Commentary({feed}){
  const [limit,setLimit]=useState(12)
  return <section className="panel lines"><h2><AudioLines/>Live commentary</h2>
    <ol>{feed.slice(0,limit).map(x=><li key={x.seq}>
      <small>{x.outcome==='Wd'||x.outcome==='Nb'?x.overs: x.legal%6===0?(x.over-1)+'.6':x.overs}</small>
      <Ball b={x}/>
      <div><b>{x.commentary||x.batter+' · '+x.outcome}</b>
      <p>{bowler(x)} to {x.batter} · {x.team} {x.runs}/{x.wickets}{x.ai?' · AI':''}</p></div>
      <small>#{x.seq}</small>
    </li>)}</ol>
    {feed.length>12&&<div className="flex flex-wrap gap-3 mt-3">
      {limit<feed.length&&<button className="prompt" onClick={()=>setLimit(n=>n+24)}>Show earlier balls ({feed.length-limit})</button>}
      {limit>12&&<button className="prompt" onClick={()=>setLimit(12)}>Latest 12 only</button>}
    </div>}</section>
}
export function Card({feed}){
  const [chosen,choose]=useState(null)
  const inning=chosen||feed[0].innings
  const balls=feed.filter(b=>b.innings===inning).reverse()
  const b=balls.at(-1)
  const {bat,bowl,extras}=figures(balls)
  return <section className="panel card">
    <h2>Scorecard</h2>
    {[1,2].map(n=><button key={n} className="prompt mr-2 my-3" aria-pressed={n===inning} onClick={()=>choose(n)}>{n===1?'Australia':'India'}</button>)}
    {!b?<p>India are yet to bat.</p>:<>
      <table><thead><tr>{['Batting','R','B','4s','6s','SR'].map(h=><th key={h}>{h}</th>)}</tr></thead>
      <tbody>{bat.map(a=><tr key={a.name}><th>{a.name}<small>{a.out?'out · '+a.out:'not out'}</small></th>
        <td>{a.r}</td><td>{a.b}</td><td>{a.f}</td><td>{a.s}</td><td>{a.b?(a.r*100/a.b).toFixed(1):'–'}</td></tr>)}</tbody></table>
      <p className="my-4">Extras {extras} · Total {b.runs}/{b.wickets} ({b.overs} overs)</p>
      <table><thead><tr>{['Bowling','O','R','W','Econ'].map(h=><th key={h}>{h}</th>)}</tr></thead>
      <tbody>{bowl.map(p=><tr key={p.name}><th>{p.name}</th><td>{overs(p.b)}</td><td>{p.r}</td><td>{p.w}</td><td>{p.b?(p.r*6/p.b).toFixed(2):'–'}</td></tr>)}</tbody></table>
    </>}
  </section>
}
