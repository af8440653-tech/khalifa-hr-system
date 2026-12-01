(()=>{'use strict';
const meta=document.querySelector('meta[name="app-version"]');
const current=meta?.content||'0';
let checking=false,reloadStarted=false;
const marker='khalifa-auto-update-attempt';
async function activateUpdate(reg){
 if(reg.waiting){reg.waiting.postMessage('SKIP_WAITING');return true}
 if(reg.installing){
  const worker=reg.installing;
  await new Promise(resolve=>{
   const done=()=>{if(worker.state==='activated'||worker.state==='redundant') {worker.removeEventListener('statechange',done);resolve()}};
   worker.addEventListener('statechange',done);done();
   setTimeout(resolve,12000);
  });
  return true;
 }
 return false;
}
async function check(){
 if(checking||reloadStarted||document.visibilityState==='hidden')return;
 checking=true;
 try{
  const response=await fetch('./version.json?live='+Date.now(),{cache:'no-store'});
  if(!response.ok)return;
  const data=await response.json();
  if(!data.version||String(data.version)===current){localStorage.setItem('khalifa-app-version',current);sessionStorage.removeItem(marker);return}
  const version=String(data.version);
  const attempted=sessionStorage.getItem(marker);
  if(attempted===version)return;
  sessionStorage.setItem(marker,version);
  reloadStarted=true;
  if('serviceWorker'in navigator){
   const reg=await navigator.serviceWorker.getRegistration();
   if(reg){await reg.update();await activateUpdate(reg)}
  }
  // Network-first SW serves the new page; query string also bypasses stale HTML caches.
  setTimeout(()=>{
   const url=new URL(location.href);url.searchParams.set('khalifa_build',version);location.replace(url.href);
  },1800);
 }catch(error){console.warn('Khalifa automatic update check:',error);reloadStarted=false}
 finally{checking=false}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',check,{once:true});else check();
setInterval(check,30000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')check()});
window.addEventListener('focus',check);
window.khalifaManualUpdate=async()=>{try{const reg=await navigator.serviceWorker?.getRegistration();if(reg){await reg.update();if(reg.waiting){reg.waiting.postMessage('SKIP_WAITING');await new Promise(resolve=>setTimeout(resolve,900))}}}catch(e){console.warn('Manual update check:',e)}const url=new URL(location.href);url.searchParams.set('khalifa_refresh',String(Date.now()));location.replace(url.href)};
if('serviceWorker'in navigator){
 navigator.serviceWorker.addEventListener('controllerchange',()=>{
  if(reloadStarted)return;
  const target=localStorage.getItem('khalifa-app-version');
  if(target&&target!==current){reloadStarted=true;location.reload()}
 });
}
})();