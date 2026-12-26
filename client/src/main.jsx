import '@fontsource-variable/inter'
import '@fontsource-variable/space-grotesk'
import {Header,Hero,Card,Timeline,Commentary} from './Match.jsx'
import {Sparkles} from 'lucide-react'
import Club from './Club.jsx'
import Arena from './Arena.jsx'
import React,{useEffect,useState} from 'react'
import {createRoot} from 'react-dom/client'
import './style.css'

import {AccountProvider} from './Account.jsx'

function App(){
  const [page,setPage]=useState('Live')
  const [feed,setFeed]=useState(()=>{
    try{return JSON.parse(localStorage.getItem('lastGame'))||[]}catch{return []}
  })
  const go=next=>{setPage(next);window.scrollTo(0,0)}
  const [status,setStatus]=useState('Connecting')
  const [rows,setRows]=useState(null)
  const [chat,setChat]=useState([])
  const [configured,setConfigured]=useState(false)
  const [summaries,setSummaries]=useState([])
  const [recap,setRecap]=useState('')
  useEffect(()=>{
    if(status==='Live'&&feed.length){
      try{localStorage.setItem('lastGame',JSON.stringify(feed))}catch{/* private storage unavailable */}
    }
  },[feed,status])
  useEffect(()=>{
    let seq=0,active,timer,buffer=[]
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
      if(!seq) buffer=[]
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
          setSummaries(ball.summaries||[])
          replaying=false
          setFeed(buffer.slice().reverse())
          setChat(ball.messages.slice().reverse())
          setConfigured(ball.configured)
          setStatus('Live')
          if(missed) setRecap(missed+' missed '+(missed===1?'delivery':'deliveries')+' · '+runs+(runs===1?' run':' runs')+' · '+wickets+(wickets===1?' wicket':' wickets'))
          return
        }
        if(ball.type==='summary'){
          setSummaries(old=>[...old,ball.item].sort((a,b)=>a.seq-b.seq).slice(-2))
          return
        }
        if(ball.type==='chat'){
          setChat(old=>[ball.message,...old.slice(0,49)])
          return
        }
        if(ball.type==='commentary'){
          buffer=buffer.map(b=>b.seq===ball.seq?{...b,commentary:ball.text,ai:ball.ai}:b)
          if(!replaying) setFeed(buffer.slice().reverse())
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
        if(buffer.at(-1)?.game!==ball.game) buffer=[]
        buffer.push(ball)
        if(!replaying) setFeed(buffer.slice().reverse())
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
  return <AccountProvider rows={rows} live={status==='Live'}><main>
    <Header page={page} go={go}/>
    {!b ? <p className="p-8" role="status">{status} · Waiting for the first delivery…</p> : <>
      <Hero feed={feed} status={status}/>
      <div className={'layout '+(page==='Predict'?'predicting':'')}>
        <section className="primary min-w-0">
          {recap&&<div className="recap"><Sparkles/><div><b>While you were away</b><p>{recap}</p></div>
            <button onClick={()=>setRecap('')}>Dismiss</button></div>}
          {(page==='Live'||page==='Scorecard')&&summaries.slice().reverse().map((item,i)=>
            <details key={item.seq} className="panel" open={i===0&&item.game===b.game}>
              <summary className="cursor-pointer font-bold">{item.ai?'AI highlights':'Scorecard highlights'} · Demo {item.game} · Innings {item.innings}</summary>
              <p className="my-2">{item.headline}</p>
              <ul className="list-disc pl-5">{item.highlights.map(line=><li key={line}>{line}</li>)}</ul>
            </details>)}
          {page==='Predict'&&<section className="panel">
            <h2>How to play</h2>
            <p>Pick the next over’s total, including extras. Your pick locks when you submit it. The first delivery closes voting, even on a wide or no-ball.</p>
            <div className="flex flex-wrap gap-5 mt-4 text-sm"><b>Exact +10</b><b>Adjacent +3</b><b>Otherwise 0</b></div>
          </section>}
          {page==='Scorecard'?<Card key={b.game} feed={feed}/>:<>
            {(page==='Live'||page==='Predict')&&<Timeline feed={feed}/>}
            {(page==='Fan chat'||page==='Ask AI')&&<Club feed={feed} live={status==='Live'} key={page} initial={page==='Fan chat'?'chat':'ask'} chat={chat} configured={configured}/>}
            <Commentary feed={feed}/>
          </>}
        </section>
        <Arena rows={rows} live={status==='Live'} next={b.next}/>
      </div>
    </>}
  </main></AccountProvider>
}
createRoot(document.getElementById('root')).render(<App/>)
if('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('/sw.js').catch(()=>{})
