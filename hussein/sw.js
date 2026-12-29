'use strict';
const BUILD='B1.11-hussein-gmail-otp-recovery';
const CACHE='khalifa-hussein-shell-'+BUILD;
const CORE=['./','./index.html','./styles.css','./app.js','../supabase-config.js','./manifest.webmanifest','./update.js','./khalifa-logo.js','../khalifa-logo.jpg','./version.json','../assets/file_00000000276881f4bf7d7e3765574837.png'];
self.addEventListener('install',event=>{
 event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  await Promise.all(CORE.map(async path=>{
   try{const url=new URL(path,self.registration.scope);url.searchParams.set('v',BUILD);const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),6500);try{const res=await fetch(new Request(url.href,{cache:'reload',signal:controller.signal}));if(res.ok)await cache.put(path,res)}finally{clearTimeout(timer)}}catch(e){console.warn('Precache skipped:',path,e)}
  }));
  // Keep the new worker waiting until the user confirms the in-app update.
 })());
});
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{
  const keys=await caches.keys();
  await Promise.all(keys.filter(key=>key.startsWith('khalifa-hussein-shell-')&&key!==CACHE).map(key=>caches.delete(key)));
  await self.clients.claim();
 })());
});
self.addEventListener('message',event=>{if(event.data==='SKIP_WAITING')self.skipWaiting()});
self.addEventListener('fetch',event=>{
 const req=event.request;
 if(req.method!=='GET')return;
 const url=new URL(req.url);
 if(url.origin!==self.location.origin)return;
 const path=url.pathname;
 const isVersion=path.endsWith('/version.json');
 const isUpdater=path.endsWith('/update.js');
 event.respondWith((async()=>{
  try{
   let response;
   if(req.mode==='navigate'&&(path.endsWith('/index.html')||path.endsWith('/hussein/'))){
    const freshUrl=new URL(req.url);
    freshUrl.searchParams.set('refresh','B1.10');
    response=await fetch(freshUrl.href,{cache:'reload',credentials:'same-origin'});
   }else{
    response=await fetch(req,{cache:(isVersion||isUpdater)?'no-store':'no-cache'});
   }
   if(response&&response.ok&&!isVersion&&!isUpdater){
    const cache=await caches.open(CACHE);
    let key=null;
    if(req.mode==='navigate')key='./index.html';
    else if(path.endsWith('/styles.css'))key='./styles.css';
    else if(path.endsWith('/app.js'))key='./app.js';
    else if(path.endsWith('/supabase-config.js'))key='../supabase-config.js';
    else if(path.endsWith('/manifest.webmanifest'))key='./manifest.webmanifest';
    if(key)cache.put(key,response.clone()).catch(()=>{});
   }
   return response;
  }catch(error){
   const cache=await caches.open(CACHE);
   if(isVersion||isUpdater)return Response.error();
   let key=null;
   if(req.mode==='navigate')key='./index.html';
   else if(path.endsWith('/styles.css'))key='./styles.css';
   else if(path.endsWith('/app.js'))key='./app.js';
   else if(path.endsWith('/supabase-config.js'))key='../supabase-config.js';
   else if(path.endsWith('/manifest.webmanifest'))key='./manifest.webmanifest';
   return key?await cache.match(key)||Response.error():Response.error();
  }
 })());
});
self.addEventListener('push',event=>{
 const fallback={title:'إشعار من شركة الخليفة',body:'لديك تحديث جديد من شركة الخليفة',url:'./'};
 let incoming={};
 try{
  if(event.data){
   try{incoming=event.data.json()||{}}
   catch(_){incoming={body:event.data.text()||''}}
  }
 }catch(error){console.warn('Push payload could not be read:',error)}
 const payload=incoming.notification&&typeof incoming.notification==='object'?{...incoming,...incoming.notification}:incoming;
 const title=String(payload.title||fallback.title);
 const message=payload.body??payload.message??payload.text??fallback.body;
 const body=typeof message==='string'?message:String(message??fallback.body);
 const url=String(payload.url||fallback.url);
 const tag=String(payload.tag||'khalifa-notice');
 event.waitUntil(self.registration.showNotification(title,{
  body,icon:'../khalifa-logo.jpg',badge:'../khalifa-logo.jpg',
  dir:'rtl',lang:'ar',visibility:'public',renotify:false,
  data:{url},tag
 }));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 const scope=new URL(self.registration.scope);
 let target=scope;
 try{
  const requested=new URL(event.notification.data?.url||scope.href,scope);
  if(requested.origin===scope.origin&&requested.pathname.startsWith(scope.pathname))target=requested;
 }catch(_){target=scope}
 event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(async list=>{
  for(const client of list){
   try{
    const current=new URL(client.url);
    if(current.origin===scope.origin&&current.pathname.startsWith(scope.pathname)){
     await client.navigate(target.href);
     return client.focus();
    }
   }catch(_){}
  }
  return self.clients.openWindow(target.href);
 }));
});
// Release 54 publish trigger
