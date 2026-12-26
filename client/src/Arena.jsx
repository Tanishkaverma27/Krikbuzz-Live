import {Target,Trophy} from 'lucide-react'
import React,{useState} from 'react'

export async function post(path,body,token){
  const response=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)})
  if(response.status===204) return
  const data=await response.json()
  if(!response.ok) throw Object.assign(new Error(data.error||'Please retry.'),{status:response.status})
  return data
}
export default function Arena({next,live,rows}){
  const [session,setSession]=useState(()=>JSON.parse(sessionStorage.getItem('fan')||'null'))
  const [signup,setSignup]=useState(false)
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState(null)
  const [pick,setPick]=useState(null)
  const round=next && [next.game,next.innings,next.over].join('-')
  const locked=pick?.round===round
  function remember(s){
    sessionStorage.setItem('fan',JSON.stringify(s))
    setSession(s)
    setPick(null)
  }
  async function run(task,windowId){
    setBusy(true)
    setMessage(null)
    try{await task()}
    catch(e){if(e.status===401) remember(null); setMessage({text:e.message,windowId:e.status===401?null:windowId})}
    finally{setBusy(false)}
  }
  return <aside className="space-y-5">
    <section className="panel">
      {session ? <>
        <div className="flex justify-between gap-2 text-sm"><b className="truncate">{session.user.name}</b>
        <button disabled={busy} onClick={()=>run(async()=>{await post('auth/logout',{},session.token);remember(null)})}>Log out</button></div>
        {next ? <form key={round} onSubmit={e=>{
          e.preventDefault()
          const bucket=new FormData(e.currentTarget).get('bucket')
          run(async()=>{
            await post('matches/demo/predictions',{...next,bucket},session.token)
            setPick({round,bucket})
          },round)
        }}>
          <h2><Target/>Predict over {next.over}</h2>
          <p>Innings {next.innings} · How many runs?</p>
          <fieldset className="flex gap-2 my-4" disabled={busy||locked||!live}>
            <legend className="sr-only">Runs in the next over</legend>
            {['0-5','6-10','11+'].map(b=><label className="choice" key={b}>
              <input className="sr-only" type="radio" name="bucket" value={b} required/>{b}
            </label>)}
          </fieldset>
          <button className="action" disabled={busy||locked||!live}>{locked?'Locked · '+pick.bucket:live?'Lock prediction':'Waiting for live score'}</button>
          <p className="mt-3">Exact +10 · Adjacent +3 · Otherwise 0</p>
        </form>:<h2>Waiting for the next innings</h2>}
      </> : <>
        <h2><Target/>{signup?'Create fan account':'Log in to predict'}</h2>
        <form className="grid gap-3 my-4" onSubmit={e=>{
          e.preventDefault()
          const details=Object.fromEntries(new FormData(e.currentTarget))
          run(async()=>remember(await post(signup?'auth/signup':'auth/login',details)))
        }}>
          {signup&&<label>Display name<input name="name" autoComplete="name" required maxLength={50}/></label>}
          <label>Email<input name="email" type="email" autoComplete="email" required/></label>
          <label>Password<input name="password" type="password" autoComplete={signup?'new-password':'current-password'} placeholder="At least 8 characters" minLength={8} required/></label>
          <button className="action" disabled={busy}>{signup?'Sign up':'Log in'}</button>
        </form>
        <button disabled={busy} onClick={()=>{setSignup(!signup);setMessage(null)}}>{signup?'Already registered? Log in':'New here? Create account'}</button>
      </>}
      {message&&(!message.windowId||message.windowId===round)&&<p className="mt-3" role="alert">{message.text}</p>}
    </section>
    <section className="panel">
      <h2><Trophy/>Live leaderboard</h2>
      <p aria-live="polite">{rows===null?'Loading standings…':!rows?'Standings unavailable':rows.length?'All demo games · Points':'Scores appear after a predicted over ends.'}</p>
      <ol>{rows?.map((row,i)=><li key={row.userId} className="flex justify-between gap-2 mt-3"><span className="truncate">{i+1}. {row.name}</span><b className="text-lime-300">{row.points}</b></li>)}</ol>
    </section>
  </aside>
}
