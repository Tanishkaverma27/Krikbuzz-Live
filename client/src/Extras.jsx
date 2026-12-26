import React,{useEffect,useState,useRef} from 'react'
import {Bell,BellRing,Mic,Activity} from 'lucide-react'
import {useAccount,post} from './Account.jsx'
import {crease,pulse} from '../../shared/pulse.js'
import {overs} from './stats.js'

export function Voice({fill,disabled}){
  const Speech=window.SpeechRecognition||window.webkitSpeechRecognition
  const recognizer=useRef()
  const [listening,set]=useState(false)
  const [notice,say]=useState('')
  useEffect(()=>()=>{const r=recognizer.current;if(r){r.onend=r.onresult=r.onerror=null;r.abort()}},[])
  function toggle(){
    if(listening){recognizer.current.stop();return}
    if(!Speech)return say('Voice input is unavailable here. Type your question below.')
    try{
      const r=recognizer.current=new Speech()
      r.lang='en-IN'
      r.onresult=e=>{
        const text=e.results[0]?.[0]?.transcript?.trim()
        if(text){fill(text);say('Check your question, then press Ask.')}
      }
      r.onend=()=>{
        set(false)
        say(previous=>previous||'No speech detected. Try again or type your question.')
      }
      r.onerror=()=>say('Could not hear you. Check microphone access or type your question.')
      say('')
      set(true)
      r.start()
    }catch{set(false);say('Microphone unavailable. Type your question below.')}
  }
  return <div className="flex flex-wrap gap-2 items-center mb-3"><button type="button" className="prompt flex items-center gap-2" aria-pressed={listening} disabled={disabled} onClick={toggle}>
    <Mic size={16}/>{listening?'Stop listening':'Ask by voice'}</button><p role="status">{notice||(listening?'Listening…':'')}</p></div>
}

export function Alerts({game,live}){
  const {session,open,expire}=useAccount()
  const [key,setKey]=useState('')
  const [on,setOn]=useState(false)
  const [busy,setBusy]=useState(false)
  const [note,setNote]=useState('')
  const supported='serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window
  const path='matches/demo/alerts'
  useEffect(()=>{
    let active=true
    setOn(false);setKey('');setNote('')
    if(!session||!supported||!live)return
    fetch('/api/'+path,{headers:{Authorization:'Bearer '+session.token}}).then(async res=>{
      if(res.status===401)return expire(session.token)
      const data=await res.json()
      if(!active)return
      setKey(data.publicKey)
      setOn(data.game===game&&Notification.permission==='granted')
    }).catch(()=>{if(active)setNote('Alerts unavailable. Reconnect to retry.')})
    return ()=>{active=false}
  },[session,game,live])
  async function toggle(){
    if(!supported)return setNote('This browser does not support web push. Try Chrome over HTTPS.')
    if(!session)return open('login')
    setBusy(true);setNote('')
    try{
      if(on){
        await post(path,{off:true},session.token)
        setOn(false)
        return
      }
      if(await Notification.requestPermission()!=='granted')return setNote('Allow notifications in your browser settings to enable alerts.')
      const registration=await navigator.serviceWorker.getRegistration()
      if(!registration?.active) return setNote('Waiting for the app to install. Retry shortly.')
      const push=registration.pushManager
      const old=await push.getSubscription()
      if(old)await old.unsubscribe()
      const subscription=await push.subscribe({userVisibleOnly:true,applicationServerKey:key})
      await post(path,{game,subscription},session.token)
      setOn(true)
    }catch(e){
      if(e.status===401)expire(session.token)
      else setNote('Could not enable or update alerts. Check notification permissions and retry.')
    }finally{setBusy(false)}
  }
  return <div className="alertBox"><button disabled={!live||busy||Boolean(session&&supported&&!key)} onClick={toggle} aria-pressed={on}>
    {on?<BellRing size={16}/>:<Bell size={16}/>}{on?'Alerts on · this match':'Wicket alerts'}</button>
    {note&&<span role="status">{note}</span>}</div>
}

export function Players({feed}){
  const b=feed[0]
  const current=crease(feed.filter(x=>x.innings===b.innings).reverse())
  if(!current)return null
  const {pair,attack}=current
  return <section className="crease" aria-label="At the crease">
    {pair.map((x,i)=><div key={x.name}><small>{i?'Non-striker':'On strike'}</small>
      <strong>{x.name} <b>{x.r} ({x.b})</b></strong>
      <span>SR {x.b?(x.r*100/x.b).toFixed(1):'–'}</span></div>)}
    <div><small>Bowling</small><strong>{attack.name} <b>{attack.w}/{attack.r}</b></strong>
      <span>{overs(attack.b)} overs</span></div>
  </section>
}

export function Momentum({feed}){
  const b=feed[0]
  const m=pulse(feed.slice().reverse())
  if(b.ended)return null
  const rival=b.team==='IND'?'AUS':'IND'
  const last=feed.slice(0,8).find(x=>x.innings===b.innings&&x.insight)
  return <section className="panel momentum"><h2><Activity/>Match momentum</h2>
    {!m.legal?<p>Waiting for the first legal ball.</p>:<>
      <div className="flex justify-between font-bold"><span className="text-lime-300">{b.team} {m.share}%</span><span className="text-sky-300">{rival} {100-m.share}%</span></div>
      <div className="meter"><div style={{width:m.share+'%'}}/></div>
      <p>{m.span===1?'This over':'Last '+m.span+' overs including this one'} · {m.runs} runs · {m.outs} {m.outs===1?'wicket':'wickets'}</p>
      <p>Recent rate {m.rate.toFixed(2)} · {m.required===null?'Benchmark 9.00':'Required '+m.required.toFixed(2)}</p>
      {last&&<p className="insight">AI pick at {last.overs} overs · {last.insight}</p>}
      <details><summary>How momentum works</summary><p>This measures recent form, not win probability. From 50%, each run per over above or below the benchmark shifts the batting side by 5 points. Each wicket costs 6. The effect builds over 12 legal balls and is capped at 45 points either way.</p></details>
    </>}
  </section>
}
