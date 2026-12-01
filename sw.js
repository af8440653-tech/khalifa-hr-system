'use strict';
const BUILD='20261201-03';
const CACHE='khalifa-shell-'+BUILD;
const CORE=['./','./index.html','./employee.html','./styles.css','./app.js','./supabase-config.js','./manifest.webmanifest','./update.js','./version.json'];
self.addEventListener('install',event=>{
 event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  await Promise.all(CORE.map(async path=>{
   try{const url=new URL(path,self.registration.scope);url.searchParams.set('v',BUILD);const res=await fetch(new Request(url.href,{cache:'reload'}));if(res.ok)await cache.put(path,res)}catch(e){console.warn('Precache skipped:',path,e)}
  }));
  await self.skipWaiting();
 })());
});
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{
  const keys=await caches.keys();
  await Promise.all(keys.filter(key=>key.startsWith('khalifa-shell-')&&key!==CACHE).map(key=>caches.delete(key)));
  await self.clients.claim();
  // Force every already-open manager/employee tab onto the just-deployed HTML.
  const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  await Promise.all(clients.map(client=>{
   try{const u=new URL(client.url);if(u.origin===self.location.origin&&u.href.startsWith(self.registration.scope))return client.navigate(client.url).catch(()=>{});}catch(e){}
  }));
 })());
});
self.addEventListener('message',event=>{if(event.data==='SKIP_WAITING')self.skipWaiting()});
self.addEventListener('fetch',event=>{
 const req=event.request;
 if(req.method!=='GET')return;
 const url=new URL(req.url);
 if(url.origin!==self.location.origin)return;
 event.respondWith((async()=>{
  try{
   const response=await fetch(req,{cache:'no-store'});
   if(response&&response.ok){const cache=await caches.open(CACHE);const key=req.mode==='navigate'?(url.pathname.endsWith('/employee.html')?'./employee.html':'./index.html'):req;cache.put(key,response.clone()).catch(()=>{})}
   return response;
  }catch(error){
   const cache=await caches.open(CACHE);
   return await cache.match(req)||await cache.match(url.pathname.endsWith('/employee.html')?'./employee.html':'./index.html')||Response.error();
  }
 })());
});
self.addEventListener('push',event=>{
 let data={title:'إشعار من شركة الخليفة',body:'لديك تحديث جديد من شركة الخليفة',url:'./employee.html'};
 try{if(event.data)data={...data,...event.data.json()}}catch(e){}
 event.waitUntil(self.registration.showNotification(data.title,{body:data.body,icon:'./icon-192.png',badge:'./icon-192.png',data:{url:data.url||'./employee.html'},tag:data.tag||'khalifa-notice'}));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 const target=new URL(event.notification.data?.url||'./employee.html',self.location.origin).href;
 event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>{
  for(const client of list){if('focus'in client){client.navigate(target);return client.focus()}}
  return self.clients.openWindow(target);
 }));
});