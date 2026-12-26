import Arena from './Arena.jsx'
import React,{useEffect,useState} from 'react'
import {createRoot} from 'react-dom/client'
import './style.css'

function App(){
  const [feed,setFeed]=useState([])
  const [status,setStatus]=useState('Connecting')
  const [rows,setRows]=useState(null)
  useEffect(()=>{
    let seq=0
    function connect(){
      const protocol=location.protocol==='https:'?'wss':'ws'
      const ws=new WebSocket(protocol+'://'+location.host+'/ws?matchId=demo&updates=1&since='+seq)
      let updated=false
      ws.onopen=()=>{
        setStatus('Live')
        fetch('/api/matches/demo/leaderboard').then(r=>r.json()).then(data=>{
          if(!updated) setRows(data.leaderboard)
        }).catch(()=>{if(!updated)setRows(undefined)})
      }
      ws.onmessage=({data})=>{
        const ball=JSON.parse(data)
        if(ball.type==='leaderboard'){updated=true;setRows(ball.leaderboard);return}
        if(ball.type!=='ball'||ball.seq<=seq) return
        if(ball.seq!==seq+1) return ws.close()
        seq=ball.seq
        setFeed(old=>[ball,...old.slice(0,7)])
      }
      ws.onclose=()=>{
        updated=true
        setStatus('Reconnecting · last saved score')
        setTimeout(connect,1200)
      }
    }
    connect()
  },[])
  const b=feed[0]
  return <main className="max-w-6xl mx-auto px-4 py-8">
    <header className="flex flex-wrap items-center justify-between gap-3 mb-7">
      <h1 className="font-black italic text-3xl">Krikbuzz <span>Live</span></h1>
      <p role="status" className="text-sm">{status}</p>
    </header>
    {!b ? <p>Waiting for the first ball…</p> : <>
      <div className="layout">
      <section className="hero rounded-2xl p-6 sm:p-10" aria-live="polite">
        <p className="uppercase tracking-widest text-xs">T20 · Demo {b.game} · Innings {b.innings}</p>
        <h2 className="text-5xl sm:text-7xl font-black my-4">{b.team} {b.runs}/{b.wickets}</h2>
        <p>{b.overs} overs · Run rate {b.runRate.toFixed(2)}</p>
        <p className="text-xl mt-5 font-bold text-lime-300">{b.ended?'Innings complete':b.target?'India need '+(b.target-b.runs)+' from '+(120-b.legal)+' balls':'Australia batting first'}</p>
      </section>
      <Arena rows={rows} live={status==='Live'} next={b.next}/>
      <section><h2 className="font-bold text-xl mb-3">Recent deliveries</h2>
      <ol>{feed.map(x=><li key={x.seq} className="flex items-center gap-4 border-b border-slate-800 py-3">
        <span className="rounded-full bg-lime-300 text-slate-950 font-bold w-10 leading-10 text-center">{x.outcome}</span>
        {x.team} · Over {x.over} · {x.runs}/{x.wickets}
        <small className="ml-auto text-slate-400">#{x.seq}</small>
      </li>)}</ol></section></div>
    </>}
  </main>
}
createRoot(document.getElementById('root')).render(<App/>)
