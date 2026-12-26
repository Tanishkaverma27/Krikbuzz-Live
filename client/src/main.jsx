import Club from './Club.jsx'
import Arena from './Arena.jsx'
import React,{useEffect,useState} from 'react'
import {createRoot} from 'react-dom/client'
import './style.css'

function App(){
  const [feed,setFeed]=useState([])
  const [status,setStatus]=useState('Connecting')
  const [rows,setRows]=useState(null)
  const [chat,setChat]=useState([])
  const [configured,setConfigured]=useState(false)
  const [recap,setRecap]=useState('')
  useEffect(()=>{
    let seq=0,active,timer
    function offline(){
      clearTimeout(timer)
      const previous=active
      active=null
      previous?.close()
      setStatus('Offline · last saved score')
    }
    function connect(){
      if(active) return
      if(!navigator.onLine) return offline()
      clearTimeout(timer)
      const protocol=location.protocol==='https:'?'wss':'ws'
      const ws=new WebSocket(protocol+'://'+location.host+'/ws?matchId=demo&updates=1&since='+seq)
      active=ws
      let updated=false
      const resume=seq
      let replaying=true,missed=0,runs=0,wickets=0
      ws.onopen=()=>{
        if(ws!==active) return
        setStatus('Syncing')
        fetch('/api/matches/demo/leaderboard').then(r=>r.json()).then(data=>{
          if(!updated && ws===active) setRows(data.leaderboard)
        }).catch(()=>{if(!updated && ws===active)setRows(undefined)})
      }
      ws.onmessage=({data})=>{
        if(ws!==active) return
        const ball=JSON.parse(data)
        if(ball.type==='snapshot'){
          replaying=false
          setChat(ball.messages.slice().reverse())
          setConfigured(ball.configured)
          setStatus('Live')
          if(missed) setRecap(missed+' missed deliveries · '+runs+' runs · '+wickets+' wickets')
          return
        }
        if(ball.type==='chat'){
          setChat(old=>[ball.message,...old.slice(0,49)])
          return
        }
        if(ball.type==='commentary'){
          setFeed(old=>old.map(b=>b.seq===ball.seq?{...b,commentary:ball.text,ai:ball.ai}:b))
          return
        }
        if(ball.type==='leaderboard'){updated=true;setRows(ball.leaderboard);return}
        if(ball.type!=='ball'||ball.seq<=seq) return
        if(ball.seq!==seq+1) return ws.close()
        if(replaying && resume && ball.seq>resume){
          missed++
          runs+=typeof ball.outcome==='number'?ball.outcome:ball.outcome==='W'?0:1
          wickets+=Number(ball.outcome==='W')
        }
        seq=ball.seq
        setFeed(old=>[ball,...old.slice(0,7)])
      }
      ws.onclose=()=>{
        if(ws!==active) return
        active=null
        updated=true
        setStatus('Reconnecting · last saved score')
        timer=setTimeout(connect,1200)
      }
    }
    window.addEventListener('offline',offline)
    window.addEventListener('online',connect)
    connect()
    return ()=>{
      window.removeEventListener('offline',offline)
      window.removeEventListener('online',connect)
      clearTimeout(timer)
      const previous=active
      active=null
      previous?.close()
    }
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
      <section className="min-w-0">
      {recap&&<div className="rounded-xl border border-sky-600 p-4 mb-4 bg-sky-950">
        <button className="float-right" onClick={()=>setRecap('')}>Dismiss</button>
        <b>While you were away</b><p>{recap}</p></div>}
      <Club chat={chat} configured={configured}/>
      <h2 className="font-bold text-xl mb-3">Live commentary</h2>
      <ol>{feed.map(x=><li key={x.seq} className="flex items-center gap-4 border-b border-slate-800 py-3">
        <span className="rounded-full bg-lime-300 text-slate-950 font-bold shrink-0 w-10 leading-10 text-center">{x.outcome}</span>
        <div><b>{x.commentary||x.batter+' · '+x.outcome}</b>
          <p className="text-sm text-slate-400">{x.team} · Over {x.over} · {x.runs}/{x.wickets}{x.ai?' · AI':''}</p></div>
        <small className="ml-auto text-slate-400">#{x.seq}</small>
      </li>)}</ol></section></div>
    </>}
  </main>
}
createRoot(document.getElementById('root')).render(<App/>)
