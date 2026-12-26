import * as webpush from 'web-push'

export function validSubscription(sub){
  try{
    const url=new URL(sub.endpoint)
    const hosts=['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com']
    return url.protocol==='https:'&&!url.port&&!url.username&&!url.password&&
      (hosts.includes(url.hostname)||url.hostname.endsWith('.notify.windows.com'))&&
      typeof sub.endpoint==='string'&&sub.endpoint.length<=2048&&
      typeof sub.keys?.p256dh==='string'&&/^[\w-]{87}$/.test(sub.keys.p256dh)&&
      typeof sub.keys.auth==='string'&&/^[\w-]{22}$/.test(sub.keys.auth)
  }catch{return false}
}

export function alerts(app,auth,history,send=webpush.sendNotification.bind(webpush)){
  const keys=webpush.generateVAPIDKeys()
  const fans=new Map()
  app.on('fanLogout',id=>fans.delete(id))
  const path='/api/matches/demo/alerts'
  const options={TTL:30,timeout:5000,vapidDetails:{...keys,subject:'https://github.com/Tanishkaverma27/Krikbuzz-Live'}}
  app.get(path,auth,(req,res)=>res.set('Cache-Control','no-store').json({publicKey:keys.publicKey,game:fans.get(req.user.id)?.game}))
  app.post(path,auth,(req,res)=>{
    const id=req.user.id
    if(req.body?.off===true){
      fans.delete(id)
      return res.sendStatus(204)
    }
    const latest=history.at(-1)
    const {game,subscription}=req.body??{}
    if(!latest||game!==latest.game||(latest.innings===2&&latest.ended))return res.sendStatus(409)
    if(!validSubscription(subscription))return res.sendStatus(400)
    const {endpoint,keys:{p256dh,auth}}=subscription
    fans.set(id,{game,sub:{endpoint,keys:{p256dh,auth}}})
    res.json({game})
  })
  return ball=>{
    const body=JSON.stringify({title:'Wicket · '+ball.team+' '+ball.runs+'/'+ball.wickets,
      body:ball.batter+' is out at '+ball.overs+' overs · Demo '+ball.game,seq:ball.seq})
    for(const [id,entry] of fans){
      if(entry.game===ball.game&&ball.outcome==='W'){
        void Promise.resolve().then(()=>send(entry.sub,body,options)).catch(error=>{
          if([404,410].includes(error.statusCode)&&fans.get(id)===entry)fans.delete(id)
        })
      }
      if(entry.game!==ball.game||ball.ended&&ball.innings===2)fans.delete(id)
    }
  }
}
