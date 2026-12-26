import {countdown} from '../../shared/pulse.js'
import {Target,Trophy} from 'lucide-react'
import React,{useState} from 'react'

import {useAccount,post} from './Account.jsx'

export default function Arena({next,live,rows:all,matchRows,ball,children}){
  const [matchOnly,filter]=useState(false)
  const rows=matchOnly?matchRows:all
  const {session,open,expire,profile,refresh}=useAccount()
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState(null)
  const [pick,setPick]=useState(null)
  const round=next && [next.game,next.innings,next.over].join('-')
  const locked=next && (profile?.predictions.find(p=>p.game===next.game&&p.innings===next.innings&&p.over===next.over)
    ||(pick?.round===round&&pick?.token===session?.token?pick:null))
  async function submit(e){
    e.preventDefault()
    if(!session) return open('login')
    const bucket=new FormData(e.currentTarget).get('bucket')
    setBusy(true)
    setMessage(null)
    try{
      await post('matches/demo/predictions',{...next,bucket},session.token)
      setPick({round,bucket,token:session.token})
      refresh()
    }catch(error){
      if(error.status===401) expire(session.token)
      else setMessage({text:error.message,windowId:round})
      if(error.status===409) refresh()
    }finally{setBusy(false)}
  }
  return <aside className="space-y-5">
    <section className="panel">
      {next ? <form key={round} onSubmit={submit}>
          <h2><Target/>Predict over {next.over}</h2>
          <p>Innings {next.innings} · How many runs?</p>
          {live&&!locked&&<p className="countdown">{countdown(ball)}</p>}
          <fieldset className="flex gap-2 my-4" disabled={busy||locked||!live}>
            <legend className="sr-only">Runs in the next over</legend>
            {['0-5','6-10','11+'].map(b=><label className="choice" key={b}>
              <input className="sr-only" type="radio" name="bucket" value={b} required={Boolean(session)}/>{b}
            </label>)}
          </fieldset>
          <button className="action" disabled={busy||locked||!live}>{locked?'Locked · '+locked.bucket:!live?'Waiting for live score':session?'Lock prediction':'Log in to lock your prediction'}</button>
          <p className="mt-3">Exact +10 · Adjacent +3 · Otherwise 0</p>
        </form>:<h2>Waiting for the next innings</h2>}
      {message&&message.windowId===round&&<p className="mt-3" role="alert">{message.text}</p>}
    </section>
    {children}
    <section className="panel">
      <h2><Trophy/>Live leaderboard</h2>
      <div className="period">
        <button aria-pressed={matchOnly} onClick={()=>filter(true)}>This match</button>
        <button aria-pressed={!matchOnly} onClick={()=>filter(false)}>All time</button>
      </div>
      <p aria-live="polite">{rows===null?'Loading standings…':!rows?'Standings unavailable':rows.length?(matchOnly?'Demo '+ball.game+' · Points':'All demo games · Points'):'Scores appear after a predicted over ends.'}</p>
      <ol>{rows?.map((row,i)=><li key={row.userId} className="flex justify-between gap-2 mt-3"><span className="truncate">{i+1}. {row.name}</span><b className="text-lime-300">{row.points}</b></li>)}</ol>
    </section>
  </aside>
}
