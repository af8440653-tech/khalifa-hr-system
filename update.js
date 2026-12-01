(()=>{'use strict';
const meta=document.querySelector('meta[name="app-version"]');
const current=meta?.content||'0';

// Employee-only updater: deliberately isolated from the manager dashboard.
const employeePage=!!document.querySelector('link[rel="manifest"][href*="employee-manifest"]')||location.pathname.endsWith('/employee.html');
if(employeePage){
 const $=id=>document.getElementById(id);
 let busy=false,latest='',startupCheck=true,checkingVersion=false;
 function notice(){
  let box=$('employeeUpdateNotice');
  if(box)return box;
  box=document.createElement('div');box.id='employeeUpdateNotice';
  box.style.cssText='position:fixed;z-index:2147483647;bottom:16px;left:50%;transform:translateX(-50%);width:min(92vw,460px);padding:13px 14px;border-radius:14px;background:#142238;color:#fff;box-shadow:0 8px 30px #0004;display:flex;align-items:center;justify-content:space-between;gap:12px;direction:rtl;font:600 14px Cairo,Arial,sans-serif';
  const label=document.createElement('span');label.id='employeeUpdateLabel';label.textContent='يتوفر تحديث جديد لبوابة الموظفين.';
  const btn=document.createElement('button');btn.id='employeeUpdateButton';btn.type='button';btn.textContent='تحديث البرنامج';
  btn.style.cssText='border:0;border-radius:9px;padding:10px 14px;background:#d9ad5d;color:#142238;font-weight:800;font:inherit;white-space:nowrap;cursor:pointer';
  btn.addEventListener('click',applyEmployeeUpdate);
  box.append(label,btn);(document.body||document.documentElement).appendChild(box);return box;
 }
 function waitForWorkerState(worker,states,ms){
  return new Promise(resolve=>{
   if(!worker){resolve(false);return}
   if(states.includes(worker.state)){resolve(true);return}
   let done=false;const finish=v=>{if(done)return;done=true;clearTimeout(timer);worker.removeEventListener('statechange',changed);resolve(v)};
   const changed=()=>{if(states.includes(worker.state))finish(true);else if(worker.state==='redundant')finish(false)};
   const timer=setTimeout(()=>finish(false),ms);worker.addEventListener('statechange',changed);
  });
 }
 async function applyEmployeeUpdate(){
  if(busy)return;busy=true;
  const btn=$('employeeUpdateButton');
  if(btn){btn.disabled=true;btn.textContent='جارٍ التحديث…'}
  try{
   if('serviceWorker'in navigator){
    const reg=await navigator.serviceWorker.getRegistration();
    if(reg){
     const controllerChange=new Promise(resolve=>{
      if(!navigator.serviceWorker.controller){resolve(false);return}
      navigator.serviceWorker.addEventListener('controllerchange',()=>resolve(true),{once:true});
     });
     await reg.update();
     let worker=reg.installing;
     if(worker){
      const installed=await waitForWorkerState(worker,['installed','activated'],15000);
      if(!installed)throw Error('تعذر تثبيت نسخة التطبيق الجديدة');
     }
     if(reg.waiting)reg.waiting.postMessage('SKIP_WAITING');
     if(reg.installing&&reg.installing.state!=='activated'){
      const activated=await waitForWorkerState(reg.installing,['activated'],15000);
      if(!activated)throw Error('تعذر تفعيل نسخة التطبيق الجديدة');
     }
     await Promise.race([controllerChange,new Promise(resolve=>setTimeout(resolve,12000))]);
    }
   }
   const target=new URL(location.href);
   target.searchParams.set('employee_build',latest||'20261201-15');
   target.searchParams.set('refresh_at',String(Date.now()));
   location.replace(target.href);
  }catch(error){
   console.warn('Employee portal update:',error);
   busy=false;
   if(btn){btn.disabled=false;btn.textContent='إعادة المحاولة'}
   const label=$('employeeUpdateLabel');if(label)label.textContent='تعذر إكمال التحديث. حاول مرة أخرى.';
  }
 }
 async function checkEmployeeVersion(){
  if(busy||checkingVersion||document.visibilityState==='hidden')return;
  checkingVersion=true;
  const isStartup=startupCheck;
  try{
   const response=await fetch(new URL('employee.html?employee_version_check='+Date.now(),document.baseURI),{cache:'no-store',credentials:'same-origin'});
   if(!response.ok)return;
   startupCheck=false;
   const html=await response.text();
   const doc=new DOMParser().parseFromString(html,'text/html');
   const remote=doc.querySelector('meta[name="app-version"]')?.content||'';
   if(remote&&remote!==current){
    latest=remote;
    const box=notice();box.style.display='flex';
    if(isStartup)await applyEmployeeUpdate();
   }else{
    const box=$('employeeUpdateNotice');if(box)box.style.display='none';
   }
  }catch(error){console.warn('Employee version check:',error)}
  finally{checkingVersion=false}
 }
 window.employeePortalCheckUpdate=checkEmployeeVersion;
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',checkEmployeeVersion,{once:true});
 else checkEmployeeVersion();
 setInterval(checkEmployeeVersion,20000);
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')checkEmployeeVersion()});
 window.addEventListener('focus',checkEmployeeVersion);
 return;
}
let checking=false,updating=false,latest='';
const $=id=>document.getElementById(id);
const marker=v=>'khalifa-auto-refresh-'+v;
function ensureNotice(){
 let box=$('khalifaUpdateNotice');
 if(box)return box;
 box=document.createElement('div');box.id='khalifaUpdateNotice';
 box.style.cssText='position:fixed;z-index:2147483647;bottom:16px;left:50%;transform:translateX(-50%);width:min(92vw,440px);padding:12px 14px;border-radius:14px;background:#142238;color:#fff;box-shadow:0 8px 30px #0004;display:none;align-items:center;justify-content:space-between;gap:12px;font:600 14px Cairo,Arial,sans-serif;direction:rtl';
 const label=document.createElement('span');label.textContent='يوجد تحديث جديد؛ تعذر تطبيقه تلقائياً.';
 const btn=document.createElement('button');btn.id='khalifaApplyUpdate';btn.type='button';btn.textContent='إعادة المحاولة';
 btn.style.cssText='border:0;border-radius:9px;padding:10px 14px;background:#d9ad5d;color:#142238;font-weight:800;font:inherit;white-space:nowrap;cursor:pointer';
 btn.addEventListener('click',applyUpdate);
 box.append(label,btn);(document.body||document.documentElement).appendChild(box);return box;
}
function showFallback(){const box=ensureNotice();box.style.display='flex';const b=$('khalifaApplyUpdate');if(b){b.disabled=false;b.textContent='إعادة المحاولة'}}
function hideNotice(){const box=$('khalifaUpdateNotice');if(box)box.style.display='none'}
function waitState(worker,states,ms){
 return new Promise(resolve=>{
  if(!worker){resolve(false);return}
  if(states.includes(worker.state)){resolve(true);return}
  let done=false;const finish=v=>{if(done)return;done=true;clearTimeout(timer);worker.removeEventListener('statechange',changed);resolve(v)};
  const changed=()=>{if(states.includes(worker.state))finish(true);else if(worker.state==='redundant')finish(false)};
  const timer=setTimeout(()=>finish(false),ms);worker.addEventListener('statechange',changed);
 });
}
async function applyUpdate(){
 if(updating)return;updating=true;
 const b=$('khalifaApplyUpdate');if(b){b.disabled=true;b.textContent='جارٍ تحديث البرنامج…'}
 const manual=$('manualUpdate');if(manual){manual.disabled=true;manual.textContent='جارٍ التحديث…'}
 try{
  if('serviceWorker'in navigator){
   const reg=await navigator.serviceWorker.getRegistration();
   if(reg){
    await reg.update().catch(()=>{});
    let worker=reg.installing;
    if(worker)await waitState(worker,['installed','activated'],10000);
    if(reg.waiting){reg.waiting.postMessage('SKIP_WAITING');await waitState(reg.waiting,['activated'],10000)}
    else if(reg.installing&&reg.installing.state!=='activated'){worker=reg.installing;await waitState(worker,['activated'],10000)}
   }
  }
 }catch(e){console.warn('Khalifa automatic update:',e)}
 const url=new URL(location.href);url.searchParams.set('kh_build',latest||'retry');location.replace(url.href);
}
async function check(){
 if(checking||updating||document.visibilityState==='hidden')return;
 checking=true;
 try{
  const r=await fetch('./version.json?check='+Date.now(),{cache:'no-store',credentials:'same-origin'});
  if(!r.ok)throw Error('version check failed: '+r.status);
  const data=await r.json();latest=String(data.version||'');
  const manual=$('employeeOfficeManualUpdate');
  if(latest&&latest!==current){
   if(manual){manual.style.display='inline-flex';manual.disabled=false;manual.textContent='تحديث البرنامج'}
   hideNotice();
   return;
  }
  if(latest===current){
   if(manual)manual.style.display='none';
   try{sessionStorage.removeItem(marker(latest))}catch(e){}
   hideNotice();
  }
 }catch(e){console.warn('Khalifa version check:',e)}
 finally{checking=false}
}
window.khalifaManualUpdate=applyUpdate;
document.addEventListener('DOMContentLoaded',check,{once:true});
if(document.readyState!=='loading')check();
setInterval(check,20000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')check()});
window.addEventListener('focus',check);
})();