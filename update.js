(()=>{'use strict';
const meta=document.querySelector('meta[name="app-version"]');
const current=meta?.content||'0';
const frame=()=>document.getElementById('gameRoomIframe');
const gameOpen=()=>{const f=frame(),w=document.getElementById('gameRoomFrame');if(!f||!w||w.classList.contains('hidden'))return false;const s=f.getAttribute('src')||'';return !!s&&s!=='about:blank'};
let checking=false,reloading=false,pendingReload=false,registrationPromise=null;
const log=(...a)=>console.info('[Khalifa updater]',...a);
async function registerWorker(){
 if(!('serviceWorker'in navigator))return null;
 if(!registrationPromise)registrationPromise=navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(async r=>{await r.update().catch(e=>log('worker update',e));return r}).catch(e=>{registrationPromise=null;throw e});
 return registrationPromise;
}
async function publishedVersion(){
 const r=await fetch('./version.json?check='+Date.now(),{cache:'no-store'});
 if(!r.ok)throw Error('تعذر قراءة رقم الإصدار: '+r.status);
 const d=await r.json();return String(d.version||'');
}
async function reloadAfterUpdate(){
 if(reloading||gameOpen())return;
 reloading=true;
 try{
  const v=await publishedVersion();
  if(v)try{sessionStorage.setItem('khalifa-last-updated-version',v)}catch{}
  const url=new URL(location.href);url.searchParams.set('__release',v||current);url.searchParams.set('__refresh',Date.now());
  location.replace(url.href);
 }catch(e){reloading=false;log('reload failed',e)}
}
async function check(){
 if(checking||reloading||document.visibilityState==='hidden')return;
 checking=true;
 try{
  const remote=await publishedVersion();
  if(!remote)return;
  const reg=await registerWorker();
  if(reg?.waiting)reg.waiting.postMessage('SKIP_WAITING');
  if(pendingReload&&!gameOpen()){pendingReload=false;await reloadAfterUpdate()}
  // The app updates silently. No GitHub link or manual-update prompt is shown.
  if(remote!==current)log('new release detected',remote);
 }catch(e){log('background update check failed',e)}
 finally{checking=false}
}
if('serviceWorker'in navigator){
 navigator.serviceWorker.addEventListener('controllerchange',()=>{
  if(gameOpen()){pendingReload=true;return}
  void reloadAfterUpdate();
 });
}
const schedule=()=>{if(!gameOpen())void check();else if(pendingReload)return};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',schedule,{once:true});else schedule();
setInterval(schedule,15000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')schedule()});
window.addEventListener('focus',schedule);
window.addEventListener('pageshow',schedule);
})();
