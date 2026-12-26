const cacheName='krikbuzz-static-v1'
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const cache=await caches.open(cacheName)
  const page=await fetch('/',{cache:'reload'})
  const html=await page.clone().text()
  const assets=[...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(x=>x[1])
  await cache.addAll([...assets,'/mark.svg','/stadium.webp','/manifest.webmanifest'])
  await cache.put('/',page)
  await self.skipWaiting()
})()))
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()))
self.addEventListener('fetch',event=>{
  const r=event.request,u=new URL(r.url)
  if(r.method!=='GET'||u.origin!==self.location.origin||u.pathname.startsWith('/api/')) return
  if(!u.pathname.startsWith('/assets/')&&!['/','/mark.svg','/stadium.webp','/manifest.webmanifest'].includes(u.pathname))return
  event.respondWith((async()=>{
    const cache=await caches.open(cacheName)
    try{
      const res=await fetch(r)
      if(res.ok) await cache.put(u.pathname,res.clone())
      return res
    }catch{return (await cache.match(u.pathname))||Response.error()}
  })())
})

self.addEventListener('push',event=>{
  const {title,body,seq}=event.data.json()
  event.waitUntil(self.registration.showNotification(title,{body,tag:'wicket-'+seq,icon:'/mark.svg'}))
})
self.addEventListener('notificationclick',event=>{
  event.notification.close()
  event.waitUntil((async()=>{
    const tabs=await self.clients.matchAll({type:'window',includeUncontrolled:true})
    const match=tabs.find(tab=>new URL(tab.url).origin===self.location.origin)
    return match?match.focus():self.clients.openWindow('/')
  })())
})
