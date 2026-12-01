(()=>{'use strict';
const meta=document.querySelector('meta[name="app-version"]');
const current=meta?.content||'0';
let checking=false,updating=false,latest='';
const $=id=>document.getElementById(id);
function ensureNotice(){
 let box=$('khalifaUpdateNotice');
 if(box)return box;
 box=document.createElement('div');box.id='khalifaUpdateNotice';
 box.style.cssText='position:fixed;z-index:2147483647;bottom:16px;left:50%;transform:translateX(-50%);width:min(92vw,440px);padding:12px 14px;border-radius:14px;background:#142238;color:#fff;box-shadow:0 8px 30px #0004;display:none;align-items:center;justify-content:space-between;gap:12px;font:600 14px Cairo,Arial,sans-serif;direction:rtl';
 const label=document.createElement('span');label.textContent='في تحديث جديد لبرنامج الخليفة';
 const btn=document.createElement('button');btn.id='khalifaApplyUpdate';btn.type='button';btn.textContent='تحديث البرنامج';
 btn.style.cssText='border:0;border-radius:9px;padding:10px 14px;background:#d9ad5d;color:#142238;font-weight:800;font:inherit;white-space:nowrap;cursor:pointer';
 btn.addEventListener('click',applyUpdate);
 box.append(label,btn);
 (document.body||document.documentElement).appendChild(box);
 return box;
}
function showUpdate(){const box=ensureNotice();box.style.display='flex';const b=$('khalifaApplyUpdate');if(b){b.disabled=false;b.textContent='تحديث البرنامج'}}
function hideUpdate(){const box=$('khalifaUpdateNotice');if(box)box.style.display='none'}
function waitForActivation(reg){
 return new Promise(resolve=>{
  const worker=reg.installing||reg.waiting;
  if(!worker){resolve();return}
  let done=false;const finish=()=>{if(done)return;done=true;clearTimeout(timer);resolve()};
  const timer=setTimeout(finish,12000);
  worker.addEventListener('statechange',()=>{
   if(worker.state==='installed'&&reg.waiting)reg.waiting.postMessage('SKIP_WAITING');
   if(worker.state==='activated'||worker.state==='redundant')finish();
  });
  if(reg.waiting)reg.waiting.postMessage('SKIP_WAITING');
 });
}
async function applyUpdate(){
 if(updating)return;updating=true;
 const b=$('khalifaApplyUpdate');if(b){b.disabled=true;b.textContent='جارٍ تطبيق التحديث…'}
 const manual=$('manualUpdate');if(manual){manual.disabled=true;manual.textContent='جارٍ التحديث…'}
 try{
  if('serviceWorker'in navigator){
   const reg=await navigator.serviceWorker.getRegistration();
   if(reg){await reg.update();if(reg.waiting)reg.waiting.postMessage('SKIP_WAITING');await waitForActivation(reg)}
  }
 }catch(e){console.warn('Khalifa service worker update:',e)}
 const url=new URL(location.href);url.searchParams.set('app_refresh',latest||String(Date.now()));location.replace(url.href);
}
async function check(){
 if(checking||updating||document.visibilityState==='hidden')return;
 checking=true;
 try{
  const r=await fetch('./version.json?check='+Date.now(),{cache:'no-store',credentials:'same-origin'});
  if(!r.ok)throw Error('version check failed: '+r.status);
  const data=await r.json();latest=String(data.version||'');
  if(latest&&latest!==current)showUpdate();else hideUpdate();
 }catch(e){console.warn('Khalifa update check:',e)}
 finally{checking=false}
}
window.khalifaManualUpdate=applyUpdate;
document.addEventListener('DOMContentLoaded',()=>{check();const manual=$('manualUpdate');if(manual)manual.addEventListener('click',applyUpdate)},{once:true});
if(document.readyState!=='loading')check();
setInterval(check,20000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')check()});
window.addEventListener('focus',check);
})();