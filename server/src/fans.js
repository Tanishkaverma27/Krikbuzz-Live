import {randomBytes,randomUUID,scrypt,timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'

const derive=promisify(scrypt)
const buckets=['0-5','6-10','11+']
const key=({game,innings,over})=>[game,innings,over].join('/')
export function nextOver(b){
  if(!b) return {game:1,innings:1,over:1}
  if(b.ended) return {game:b.game+Number(b.innings===2),innings:b.innings===1?2:1,over:1}
  if(b.over===20) return null
  return {game:b.game,innings:b.innings,over:b.over+1}
}
export function points(bucket,runs){
  const distance=Math.abs(buckets.indexOf(bucket)-(runs<=5?0:runs<=10?1:2))
  return [10,3,0][distance]
}
export function installFans(app,{history,users=[],picks=[],insert=async()=>{}},tick,broadcast,locked){
  const sessions=new Map(), registering=new Set(), pending=new Set()
  const totals=new Map(), completed=new Set()
  function record(b,prev){
    const id=key(b)
    const legalBefore=prev && key(prev)===id?prev.legal:0
    const delta=b.runs-(prev && prev.game===b.game && prev.innings===b.innings?prev.runs:0)
    totals.set(id,(totals.get(id)||0)+delta)
    if(b.ended || (b.legal>legalBefore && b.legal%6===0)) completed.add(id)
    return completed.has(id)
  }
  history.forEach((b,i)=>record(b,history[i-1]))
  function board(game){
    const scores=new Map()
    for(const pick of picks){
      if(game!=null && pick.game!==game) continue
      if(!completed.has(key(pick))) continue
      const entry=scores.get(pick.userId)??{userId:pick.userId,name:pick.name,points:0}
      entry.points+=points(pick.bucket,totals.get(key(pick)))
      scores.set(pick.userId,entry)
    }
    return [...scores.values()].sort((a,b)=>b.points-a.points||a.name.localeCompare(b.name))
  }
  const fail=(res,status,error)=>res.status(status).json({error})
  const attempts=new Map()
  app.post(['/api/auth/signup','/api/auth/login'],async(req,res)=>{
    const signup=req.path.endsWith('/signup')
    const {email,password,name}=req.body??{}
    if(typeof email!=='string'||email.length>254||!/^\S+@\S+\.\S+$/.test(email.trim())||
      typeof password!=='string'||password.length<8||password.length>256||
      (signup && (typeof name!=='string'||!name.trim()||name.length>50)))
      return fail(res,400,'Enter valid details and a password of at least 8 characters.')
    const id=email.trim().toLowerCase()
    const recent=(attempts.get(req.ip)||[]).filter(t=>Date.now()-t<60000)
    if(recent.length>=30) return fail(res,429,'Try again in one minute.')
    attempts.set(req.ip,[...recent,Date.now()])
    let account=users.find(u=>u._id===id)
    if(signup){
      if(account||registering.has(id)) return fail(res,409,'Email already registered.')
      registering.add(id)
      try{
        const salt=randomBytes(16).toString('hex')
        const hash=(await derive(password,salt,64)).toString('hex')
        account={_id:id,id:randomUUID(),name:name.trim(),role:'fan',salt,hash}
        await insert('users',account)
        users.push(account)
      }finally{registering.delete(id)}
    }else{
      const hash=await derive(password,account?.salt??'missing',64)
      if(!account||!timingSafeEqual(hash,Buffer.from(account.hash,'hex'))) return fail(res,401,'Invalid email or password.')
    }
    const token=randomBytes(32).toString('hex')
    const user={id:account.id,email:id,name:account.name,role:account.role}
    for(const [k,v] of sessions) if(v.expires<=Date.now()) sessions.delete(k)
    sessions.set(token,{user,expires:Date.now()+86400000})
    res.set('Cache-Control','no-store').json({token,user})
  })
  function auth(req,res,next){
    const token=req.headers.authorization?.match(/^Bearer (\w+)$/i)?.[1]
    const session=sessions.get(token)
    if(!session||session.expires<=Date.now()) return fail(res,401,'Please log in again.')
    req.user=session.user
    req.token=token
    next()
  }
  app.post('/api/auth/logout',auth,(req,res)=>{app.emit('fanLogout',req.user.id);sessions.delete(req.token);res.sendStatus(204)})
  const path='/api/matches/demo'
  app.get(path+'/me',auth,(req,res)=>{
    const own=picks.filter(p=>p.userId===req.user.id).map(p=>{
      const runs=completed.has(key(p))?totals.get(key(p)):null
      return {game:p.game,innings:p.innings,over:p.over,bucket:p.bucket,runs,points:runs===null?null:points(p.bucket,runs)}
    }).reverse()
    const settled=own.filter(p=>p.points!==null)
    const correct=settled.filter(p=>p.points===10).length
    const rank=board().findIndex(row=>row.userId===req.user.id)+1
    res.set('Cache-Control','private, no-store').json({user:req.user,predictions:own,
      stats:{rank:rank||null,points:settled.reduce((n,p)=>n+p.points,0),correct,total:own.length,
        settled:settled.length,accuracy:settled.length?Math.round(correct*1000/settled.length)/10:null}})
  })
  app.post(path+'/simulate',auth,async(req,res)=>{
    if(req.user.role!=='admin') return fail(res,403,'Admin only.')
    if(locked()) return fail(res,409,'Delivery in progress.')
    await tick()
    res.json({ball:history.at(-1)})
  })
  function standings(){
    const game=history.at(-1)?.game??1
    return {game,leaderboard:board(),matchBoard:board(game)}
  }
  app.get(path+'/leaderboard',(_,res)=>res.json({...standings(),next:nextOver(history.at(-1))}))
  app.post(path+'/predictions',auth,async(req,res)=>{
    const {innings,over,bucket,game}=req.body??{}
    if(!buckets.includes(bucket)||![1,2].includes(innings)||!Number.isInteger(over)||over<1||over>20)
      return fail(res,400,'Invalid prediction.')
    const next=nextOver(history.at(-1))
    // A database write only closes voting if this delivery changes the window.
    const writing=locked()
    const closing=writing && next && (!writing.next || key(writing.next)!==key(next))
    if(closing||!next||next.innings!==innings||next.over!==over||(game!==undefined&&game!==next.game))
      return fail(res,409,'Prediction window closed. Check the next over.')
    const id=key(next)+'/'+req.user.id
    if(pending.has(id)||picks.some(p=>p._id===id)) return fail(res,409,'Prediction already locked.')
    const pick={_id:id,...next,userId:req.user.id,name:req.user.name,bucket}
    pending.add(id)
    try{
      await insert('predictions',pick)
      picks.push(pick)
      if(completed.has(key(pick))) broadcast({type:'leaderboard',...standings()})
      res.json({prediction:pick})
    }finally{pending.delete(id)}
  })
  function onBall(ball){
    if(record(ball,history.at(-2)) || (history.length>1 && history.at(-2).game!==ball.game)) broadcast({type:'leaderboard',...standings()})
  }
  return {auth,onBall}
}
