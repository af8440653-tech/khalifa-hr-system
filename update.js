(()=>{'use strict';
const meta=document.querySelector('meta[name="app-version"]');
const current=meta?.content||'0';
const frame=()=>document.getElementById('gameRoomIframe');
const gameOpen=()=>{const f=frame(),w=document.getElementById('gameRoomFrame');return !!(f&&w&&!w.classList.contains('hidden')&&(f.getAttribute('src')||'')!=='')};
let checking=false,reloading=false,pendingReload=false,registrationPromise=null,notice=null;
function showNotice(message){if(!notice){notice=document.createElement('div');notice.id='khalifaUpdateStatus';notice.setAttribute('role','status');notice.style.cssText='position:fixed;z-index:99999;top:12px;left:12px;right:12px;max-width:520px;margin:auto;padding:12px 16px;border-radius:12px;background:#14283d;color:#fff;text-align:center;font:600 14px Cairo,sans-serif;box-shadow:0 8px 24px #0003';document.body.appendChild(notice)}notice.textContent=message;notice.hidden=false}
function versionIsNewer(remote,local){const a=String(remote||'').replace(/^v/i,'').split('.').map(x=>parseInt(x,10)||0),b=String(local||'').replace(/^v/i,'').split('.').map(x=>parseInt(x,10)||0);for(let i=0;i<Math.max(a.length,b.length);i++){if((a[i]||0)>(b[i]||0))return true;if((a[i]||0)<(b[i]||0))return false}return false}
async function registerWorker(){if(!('serviceWorker'in navigator))return null;if(!registrationPromise)registrationPromise=navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(async r=>{await r.update().catch(()=>{});return r}).catch(e=>{registrationPromise=null;throw e});return registrationPromise}
async function publishedVersion(){const r=await fetch('./version.json?check='+Date.now(),{cache:'no-store'});if(!r.ok)throw Error('version '+r.status);const d=await r.json();return String(d.version||'')}
async function reloadAfterUpdate(){if(reloading||gameOpen())return;reloading=true;showNotice('تم تحديث برنامج الخليفة، جاري إعادة فتحه...');try{const v=await publishedVersion();const url=new URL(location.href);url.searchParams.set('__release',v||current);url.searchParams.set('__refresh',Date.now());location.replace(url.href)}catch(e){reloading=false;showNotice('تعذر إكمال التحديث الآن. سيُعاد المحاولة تلقائيًا.')}}
async function check(){if(checking||reloading||document.visibilityState==='hidden')return;checking=true;try{const remote=await publishedVersion();if(!remote)return;const reg=await registerWorker();if(versionIsNewer(remote,current))showNotice('يوجد تحديث جديد لبرنامج الخليفة، جاري تثبيته تلقائيًا...');if(reg?.waiting)reg.waiting.postMessage('SKIP_WAITING');if(pendingReload&&!gameOpen()){pendingReload=false;await reloadAfterUpdate()}}catch(e){console.info('[Khalifa updater]',e)}finally{checking=false}}
if('serviceWorker'in navigator)navigator.serviceWorker.addEventListener('controllerchange',()=>{if(gameOpen()){pendingReload=true;return}void reloadAfterUpdate()});
const schedule=()=>{if(!gameOpen())void check()};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',schedule,{once:true});else schedule();
window.addEventListener('pageshow',schedule);window.addEventListener('focus',schedule);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')schedule()});setInterval(schedule,15000);
})();
