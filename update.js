(()=>{'use strict';
const meta=document.querySelector('meta[name="app-version"]');
const current=meta?.content||'0';
let latest='',checking=false,updating=false,lastAttempt='';
const log=(...x)=>console.info('[Khalifa updater]',...x);
const waitWorker=worker=>new Promise(resolve=>{
 if(!worker){resolve(false);return}
 if(worker.state==='activated'){resolve(true);return}
 let done=false;const finish=v=>{if(done)return;done=true;clearTimeout(timer);worker.removeEventListener('statechange',changed);resolve(v)};
 const changed=()=>{if(worker.state==='activated')finish(true);else if(worker.state==='redundant')finish(false)};
 const timer=setTimeout(()=>finish(worker.state==='activated'),18000);
 worker.addEventListener('statechange',changed);
});
async function publishedVersion(){
 const r=await fetch('./version.json?__khalifa_version='+Date.now(),{cache:'no-store',credentials:'same-origin'});
 if(!r.ok)throw Error('تعذر قراءة رقم الإصدار');
 const data=await r.json();return String(data.version||'');
}
async function pageVersion(){
 const u=new URL(location.href);u.searchParams.set('__khalifa_html_check',String(Date.now()));
 const r=await fetch(u.href,{cache:'no-store',credentials:'same-origin'});
 if(!r.ok)throw Error('تعذر فحص صفحة البرنامج');
 const doc=new DOMParser().parseFromString(await r.text(),'text/html');
 return doc.querySelector('meta[name="app-version"]')?.content||'';
}
async function activateWorker(){
 if(!('serviceWorker'in navigator))return;
 const reg=await navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'});
 await reg.update().catch(e=>log('SW update check',e));
 let worker=reg.installing||reg.waiting;
 if(worker){
  if(reg.waiting)reg.waiting.postMessage('SKIP_WAITING');
  const ok=await waitWorker(worker);
  if(!ok)throw Error('انتهت مهلة تفعيل نسخة التخزين الجديدة');
 }
 if(reg.waiting)reg.waiting.postMessage('SKIP_WAITING');
 await navigator.serviceWorker.ready;
}
async function applyLatest(){
 if(updating||!latest)return;updating=true;
 try{
  await activateWorker();
  if('caches'in window){
   const keep='khalifa-shell-'+latest;
   const keys=await caches.keys();
   await Promise.all(keys.filter(k=>k.startsWith('khalifa-shell-')&&k!==keep).map(k=>caches.delete(k)));
  }
 }catch(e){log('تفعيل نسخة التخزين تعذر، سيتم إعادة تحميل الملفات من الشبكة',e)}
 const u=new URL(location.href);
 u.searchParams.set('__khalifa_release',latest);
 u.searchParams.set('__reload',String(Date.now()));
 location.replace(u.href);
}
async function check(){
 if(checking||updating||document.visibilityState==='hidden')return;
 checking=true;
 try{
  const remote=await publishedVersion();
  if(!remote||remote===current){latest='';return}
  latest=remote;
  const livePage=await pageVersion();
  if(livePage!==remote){log('في انتظار اكتمال نشر صفحة الإصدار',remote,livePage);return}
  if(lastAttempt===remote&&Date.now()-window.__khalifaLastUpdateAttempt<30000)return;
  lastAttempt=remote;window.__khalifaLastUpdateAttempt=Date.now();
  log('تحديث تلقائي إلى',remote);
  await applyLatest();
 }catch(e){log('version check failed',e)}
 finally{checking=false}
}
window.khalifaManualUpdate=async()=>{try{latest=await publishedVersion();await applyLatest()}catch(e){log(e);location.reload()}};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',check,{once:true});else check();
setInterval(check,15000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')check()});
window.addEventListener('focus',check);
})();