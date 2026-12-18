'use strict';
const BUILD='V1.10.25-whatsapp-voice-chat';
const CACHE='khalifa-shell-'+BUILD;
const CORE=['./','./index.html','./employee.html','./styles.css','./app.js','./whatsapp.html','./whatsapp.js','./supabase-config.js','./manifest.webmanifest','./employee-manifest.webmanifest','./update.js','./games/xo.html','./games/ludo.html','./games/ludo-notifications.js','./khalifa-logo.js','./khalifa-logo.jpg','./assets/file_00000000276881f4bf7d7e3765574837.png','./version.json'];
self.addEventListener('install',event=>{
 event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  await Promise.all(CORE.map(async path=>{
   try{const url=new URL(path,self.registration.scope);url.searchParams.set('v',BUILD);const res=await fetch(new Request(url.href,{cache:'reload'}));if(res.ok)await cache.put(path,res)}catch(e){console.warn('Precache skipped:',path,e)}
  }));
  await self.skipWaiting();
 })());
});
async function closeExpiredRazanNotifications(){
 const cutoff=Date.now()-86400000;
 const notices=await self.registration.getNotifications();
 for(const notice of notices){
  const title=notice.title||'';
  const isRazan=title.startsWith('رزان:')||title==='رسالة تحفيزية من رزان'||title.startsWith('الأستاذة إيمان:')||title==='رسالة تحفيزية من الأستاذة إيمان';
  if(isRazan&&Number(notice.timestamp||0)>0&&notice.timestamp<cutoff)notice.close();
 }
}
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{
  await closeExpiredRazanNotifications();
  const keys=await caches.keys();
  await Promise.all(keys.filter(key=>key.startsWith('khalifa-shell-')&&key!==CACHE).map(key=>caches.delete(key)));
  await self.clients.claim();
 })());
});
self.addEventListener('message',event=>{if(event.data==='SKIP_WAITING')self.skipWaiting();if(event.data==='CLEAN_EXPIRED_RAZAN_NOTIFICATIONS')event.waitUntil(closeExpiredRazanNotifications())});
self.addEventListener('fetch',event=>{
 const req=event.request;
 if(req.method!=='GET')return;
 const url=new URL(req.url);
 if(url.origin!==self.location.origin)return;
 const path=url.pathname;
 // The employee V1.5 worker must never intercept Hussein B1 assets or navigations. // Publish the scoped isolation fix.
 const husseinPath=new URL('hussein/',self.registration.scope).pathname;
 if(path===husseinPath.slice(0,-1)||path.startsWith(husseinPath))return;
 const isVersion=path.endsWith('/version.json');
 const isUpdater=path.endsWith('/update.js');
 event.respondWith((async()=>{
  try{
   let response;
   if(req.mode==='navigate'&&path.endsWith('/employee.html')){
    const freshUrl=new URL(req.url);
    freshUrl.searchParams.set('refresh','V1.10.20');
    response=await fetch(freshUrl.href,{cache:'reload',credentials:'same-origin'});
   }else{
    response=await fetch(req,{cache:(isVersion||isUpdater)?'no-store':'no-cache'});
   }
   if(response&&response.ok&&!isVersion&&!isUpdater){
    const cache=await caches.open(CACHE);
    let key=null;
    if(req.mode==='navigate'){if(path.endsWith('/employee.html'))key='./employee.html';else if(path.endsWith('/games/xo.html'))key='./games/xo.html';else if(path.endsWith('/games/ludo.html'))key='./games/ludo.html';else if(path.endsWith('/index.html')||path.endsWith('/'))key='./index.html'}
    else if(path.endsWith('/styles.css'))key='./styles.css';
    else if(path.endsWith('/app.js'))key='./app.js';
    else if(path.endsWith('/games/xo.html'))key='./games/xo.html';
   else if(path.endsWith('/games/ludo.html'))key='./games/ludo.html';
   else if(path.endsWith('/games/ludo-notifications.js'))key='./games/ludo-notifications.js';
    else if(path.endsWith('/games/ludo.html'))key='./games/ludo.html';
   else if(path.endsWith('/games/ludo-notifications.js'))key='./games/ludo-notifications.js';
   else if(path.endsWith('/supabase-config.js'))key='./supabase-config.js';
    else if(path.endsWith('/manifest.webmanifest'))key='./manifest.webmanifest';
    else if(path.endsWith('/employee-manifest.webmanifest'))key='./employee-manifest.webmanifest';
    if(key)cache.put(key,response.clone()).catch(()=>{});
   }
   return response;
  }catch(error){
   const cache=await caches.open(CACHE);
   if(isVersion||isUpdater)return Response.error();
   let key=null;
   if(req.mode==='navigate'&&path.endsWith('/employee.html'))key='./employee.html';
   else if(req.mode==='navigate'&&path.endsWith('/games/xo.html'))key='./games/xo.html';
   else if(req.mode==='navigate'&&path.endsWith('/games/ludo.html'))key='./games/ludo.html';
   else if(req.mode==='navigate'&&(path.endsWith('/index.html')||path.endsWith('/')))key='./index.html';
   else if(path.endsWith('/styles.css'))key='./styles.css';
   else if(path.endsWith('/app.js'))key='./app.js';
    else if(path.endsWith('/games/xo.html'))key='./games/xo.html';
   else if(path.endsWith('/supabase-config.js'))key='./supabase-config.js';
   else if(path.endsWith('/manifest.webmanifest'))key='./manifest.webmanifest';
   return key?await cache.match(key)||Response.error():Response.error();
  }
 })());
});
self.addEventListener('push',event=>{
 const fallback={title:'إشعار من شركة الخليفة',body:'لديك تحديث جديد من شركة الخليفة',url:'/khalifa-hr-system/'};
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
 const kind=String(payload.kind||'general');
 event.waitUntil((async()=>{
  await closeExpiredRazanNotifications();
  const logo=new URL('khalifa-logo.jpg',self.registration.scope).href;
  const senderImage=String(payload.avatar_url||payload.icon||logo);
  await self.registration.showNotification(title,{
   body,icon:senderImage,badge:logo,image:senderImage,
   timestamp:Date.parse(payload.created_at)||Date.now(),
   dir:'rtl',lang:'ar',visibility:'public',renotify:false,silent:false,
   vibrate:(kind==='prayer'||kind==='attendance_reminder')?[180,90,180]:undefined,
   requireInteraction:kind==='attendance_reminder',
   actions:kind==='attendance_reminder'?[{action:'attendance',title:'سجّل حضورك'}]:[],
   data:{url,createdAt:payload.created_at||null},tag
  });
 })());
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
// Release 59 Iman assistant update
