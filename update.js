(()=>{'use strict';
const meta=document.querySelector('meta[name="app-version"]');
const current=meta?.content||'0';
let checking=false,reloading=false;
const key='khalifa-update-attempt';
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function waitForWorker(reg){
 if(!('serviceWorker'in navigator))return;
 await new Promise(resolve=>{
  let finished=false;
  const finish=()=>{if(finished)return;finished=true;clearTimeout(timer);navigator.serviceWorker.removeEventListener('controllerchange',finish);resolve()};
  const timer=setTimeout(finish,9000);
  navigator.serviceWorker.addEventListener('controllerchange',finish,{once:true});
  const worker=reg.installing||reg.waiting;
  if(worker){
   const state=()=>{if(worker.state==='installed'&&reg.waiting)reg.waiting.postMessage('SKIP_WAITING');if(worker.state==='activated'||worker.state==='redundant')finish()};
   worker.addEventListener('statechange',state);state();
  }else if(reg.waiting){reg.waiting.postMessage('SKIP_WAITING')}
 });
}
async function refreshTo(version){
 if(reloading)return;
 reloading=true;
 try{
  if('serviceWorker'in navigator){
   const reg=await navigator.serviceWorker.getRegistration();
   if(reg){await reg.update();if(reg.waiting)reg.waiting.postMessage('SKIP_WAITING');await waitForWorker(reg)}
  }
 }catch(error){console.warn('Khalifa worker update:',error)}
 const url=new URL(location.href);
 url.searchParams.set('khalifa_build',version||String(Date.now()));
 location.replace(url.href);
}
async function check(force=false){
 if(checking||reloading||(!force&&document.visibilityState==='hidden'))return;
 checking=true;
 try{
  const response=await fetch('./version.json?check='+Date.now(),{cache:'no-store',credentials:'same-origin'});
  if(!response.ok)throw Error('تعذر قراءة إصدار البرنامج: '+response.status);
  const data=await response.json();
  const latest=String(data.version||'');
  if(!latest||latest===current){try{sessionStorage.removeItem(key)}catch(e){}return}
  let previous='';
  try{previous=sessionStorage.getItem(key)||'';sessionStorage.setItem(key,latest)}catch(e){}
  if(previous===latest&&!force)return;
  await refreshTo(latest);
 }catch(error){console.warn('Khalifa automatic update check:',error)}
 finally{checking=false}
}
window.khalifaManualUpdate=()=>refreshTo('manual-'+Date.now());
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>check(),{once:true});else check();
setInterval(()=>check(),15000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')check(true)});
window.addEventListener('focus',()=>check(true));
})();