import React,{createContext,useContext,useEffect,useRef,useState} from 'react'
import {ChevronDown,UserRound,History,LogOut,X} from 'lucide-react'

const Account=createContext(null)
export const useAccount=()=>useContext(Account)
export async function post(path,body,token){
  const response=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)})
  if(response.status===204) return
  const data=await response.json()
  if(!response.ok) throw Object.assign(new Error(data.error||'Please retry.'),{status:response.status})
  return data
}

export function AccountProvider({children,rows,live}){
  const [session,setSession]=useState(()=>{
    try{return JSON.parse(sessionStorage.getItem('fan')||'null')}catch{return null}
  })
  const current=useRef(session)
  const [profile,setProfile]=useState(null)
  const [failed,setFailed]=useState(false)
  const [mode,open]=useState('')
  const [revision,setRevision]=useState(0)
  const refresh=()=>setRevision(n=>n+1)
  function remember(value){
    current.current=value
    try{
      if(value) sessionStorage.setItem('fan',JSON.stringify(value))
      else sessionStorage.removeItem('fan')
    }catch{/* private browsing can disable storage */}
    setSession(value)
    setProfile(null)
    setFailed(false)
    open('')
  }
  function expire(token){
    if(token&&token===current.current?.token){
      remember(null)
      open('expired')
    }
  }
  useEffect(()=>{
    if(!session||!live) return
    const controller=new AbortController()
    const {signal}=controller
    setFailed(false)
    fetch('/api/matches/demo/me',{headers:{Authorization:'Bearer '+session.token},signal,cache:'no-store'})
      .then(async r=>{
        if(signal.aborted) return
        if(r.status===401) return expire(session.token)
        if(!r.ok) throw Error()
        const data=await r.json()
        if(!signal.aborted) setProfile(data)
      }).catch(()=>{if(!signal.aborted)setFailed(true)})
    return ()=>controller.abort()
  },[session,live,rows,revision])
  return <Account.Provider value={{session,remember,expire,open,profile,refresh,failed,live}}>
    {children}
    {mode&&<AccountDialog mode={mode}/>}
  </Account.Provider>
}

export function AccountMenu(){
  const {session,remember,open,profile,refresh}=useAccount()
  const [shown,show]=useState(false)
  const root=useRef(null)
  const trigger=useRef(null)
  useEffect(()=>{
    if(!shown)return
    const outside=e=>{if(!root.current?.contains(e.target))show(false)}
    document.addEventListener('pointerdown',outside)
    return ()=>document.removeEventListener('pointerdown',outside)
  },[shown])
  if(!session)return <div className="account"><button onClick={()=>open('login')}>Log in</button>
    <button className="join" onClick={()=>open('signup')}>Sign up</button></div>
  function view(section){
    show(false)
    trigger.current.focus()
    refresh()
    open(section)
  }
  const name=session.user.name
  return <div className="account" ref={root} onKeyDown={e=>{
    if(e.key==='Escape'){show(false);trigger.current.focus()}
  }} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))show(false)}}>
    <button ref={trigger} aria-label={'Account for '+name} aria-expanded={shown} onClick={()=>show(!shown)}>
      <b className="avatar">{Array.from(name)[0].toUpperCase()}</b>
      <span className="truncate max-w-24">{name.split(' ')[0]}</span><ChevronDown size={15}/>
    </button>
    {shown&&<div className="accountList">
      <p className="truncate font-bold">{name}</p>
      {profile&&<p className="text-sm text-slate-300 mb-2">{profile.stats.points} points · {profile.stats.rank?'Rank #'+profile.stats.rank:'Unranked'}</p>}
      <button onClick={()=>view('profile')}><UserRound size={17}/>My profile</button>
      <button onClick={()=>view('history')}><History size={17}/>My predictions</button>
      <button onClick={()=>{
        show(false)
        remember(null)
        post('auth/logout',{},session.token).catch(()=>{})
      }}><LogOut size={17}/>Log out</button>
    </div>}
  </div>
}

function AccountDialog({mode}){
  const {open,remember,session,profile,failed,live,refresh}=useAccount()
  const ref=useRef(null)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const signup=mode==='signup'
  const history=mode==='history'
  const title=session?(history?'My predictions':'My profile'):signup?'Create fan account':'Log in'
  useEffect(()=>{
    const el=ref.current
    el.showModal()
    return ()=>el.close()
  },[])
  async function login(e){
    e.preventDefault()
    const body=Object.fromEntries(new FormData(e.currentTarget))
    setBusy(true)
    setError('')
    try{remember(await post(signup?'auth/signup':'auth/login',body))}
    catch(e){setError(e.message)}
    finally{setBusy(false)}
  }
  const stats=profile?.stats
  return <dialog className="panel accountDialog" ref={ref} aria-labelledby="account-title"
    onCancel={e=>{e.preventDefault();if(!busy)open('')}}>
    <div className="flex items-center justify-between"><h2 id="account-title"><UserRound/>{title}</h2>
      <button aria-label="Close" disabled={busy} className="p-2" onClick={()=>open('')}><X size={20}/></button></div>
    {session?<>
      <strong>{session.user.name}</strong><p>{session.user.email}</p>
      <button className="prompt my-4" onClick={()=>open(history?'profile':'history')}>{history?'My profile':'My predictions'}</button>
      {!live?<p role="status">Reconnect to update your stats.</p>:failed?<p role="alert">Stats unavailable. <button onClick={refresh}>Retry</button></p>:!profile&&<p role="status">Loading stats…</p>}
      {stats&&(history?<ol className="space-y-3">
        {!stats.total&&<li>No predictions yet. Pick a bucket before the next over starts.</li>}
        {profile.predictions.map(p=><li key={[p.game,p.innings,p.over].join('-')} className="border-t border-slate-700 pt-3">
          <b className="float-right text-lime-300">{p.points===null?'Pending':'+'+p.points+' pts'}</b>
          <strong>Over {p.over} · {p.bucket}</strong>
          <p>Demo {p.game} · Innings {p.innings}{p.runs!==null?' · '+p.runs+' runs':''}</p>
        </li>)}
      </ol>:<>
        <dl className="grid grid-cols-2 gap-2 mb-4">{[
          ['Total points',stats.points],['Rank',stats.rank?'#'+stats.rank:'Unranked'],
          ['Predictions',stats.total],['Exact picks',stats.correct],
          ['Accuracy',stats.accuracy===null?'—':stats.accuracy+'%'],['Pending',stats.total-stats.settled]
        ].map(([label,value])=><div className="bg-slate-950/50 rounded-xl p-3" key={label}>
          <dt className="text-sm text-slate-300">{label}</dt><dd className="text-lg font-bold text-lime-300">{value}</dd>
        </div>)}</dl><p>Accuracy counts exact picks across settled overs in all demo games.</p>
      </>)}
    </>:<>
      <p>{mode==='expired'?'Your session expired. Please log in again.':'Join fan chat, lock predictions and track your points.'}</p>
      <form className="grid gap-3 my-4" onSubmit={login}>
        {signup&&<label>Display name<input name="name" autoComplete="name" required maxLength={50}/></label>}
        <label>Email<input name="email" type="email" autoComplete="email" required/></label>
        <label>Password<input name="password" type="password" autoComplete={signup?'new-password':'current-password'} placeholder="At least 8 characters" minLength={8} required/></label>
        {error&&<p role="alert">{error}</p>}
        <button className="action" disabled={busy}>{busy?'Please wait…':signup?'Sign up':'Log in'}</button>
      </form>
      <button disabled={busy} onClick={()=>{open(signup?'login':'signup');setError('')}}>{signup?'Already registered? Log in':'New here? Sign up'}</button>
    </>}
  </dialog>
}
