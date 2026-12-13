(()=>{'use strict';
const meta=document.querySelector('meta[name="app-version"]');
const current=meta?.content||'0';
const frame=()=>document.getElementById('gameRoomIframe');
const gameOpen=()=>{const f=frame(),w=document.getElementById('gameRoomFrame');if(!f||!w||w.classList.contains('hidden'))return false;const s=f.getAttribute('src')||'';return !!s&&s!=='about:blank'};
let latest='',checking=false,updating=false,prompt=null,registrationPromise=null,pendingReload=false;
const hadController=!!navigator.serviceWorker?.controller;
const log=(...a)=>console.info('[Khalifa updater]',...a);
function showPrompt(){if(prompt||!document.body||gameOpen())return;prompt=document.createElement('button');prompt.type='button';prompt.className='khalifa-update-prompt';prompt.textContent='تحديث جديد متاح · تحديث البرنامج';prompt.setAttribute('aria-label','تحديث برنامج الخليفة');prompt.addEventListener('click',()=>window.khalifaManualUpdate());document.body.appendChild(prompt)}
function hidePrompt(){if(prompt){prompt.remove();prompt=null}}
async function registerWorker(){if(!('serviceWorker'in navigator))return null;if(!registrationPromise)registrationPromise=navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(async r=>{await r.update().catch(e=>log('worker update',e));return r}).catch(e=>{registrationPromise=null;throw e});return registrationPromise}
async function publishedVersion(){const r=await fetch('./version.json?check='+Date.now(),{cache:'no-store'});if(!r.ok)throw Error('تعذر قراءة رقم الإصدار');const d=await r.json();return String(d.version||'')}
async function reloadAfterUpdate(){try{if(!latest){const v=await publishedVersion();latest=v}if(latest){try{localStorage.setItem('khalifa-installed-version',latest)}catch{}}const url=new URL(location.href);url.searchParams.set('__khalifa_release',latest||Date.now());url.searchParams.set('__reload',Date.now());location.replace(url.href)}catch(e){log('reload after worker update failed',e)}}
async function check(){if(checking||updating||document.visibilityState==='hidden'||gameOpen())return;checking=true;try{const remote=await publishedVersion();if(!remote)return;latest=remote;if(remote===current){try{localStorage.setItem('khalifa-installed-version',remote)}catch{}}const reg=await registerWorker();if(remote!==current||reg?.waiting){showPrompt()}else hidePrompt();if(pendingReload&&!gameOpen()){pendingReload=false;await reloadAfterUpdate()}}catch(e){log('version check failed',e)}finally{checking=false}}
async function applyLatest(){if(updating||gameOpen())return;updating=true;if(prompt){prompt.disabled=true;prompt.textContent='جارٍ تحديث البرنامج...'}try{const reg=await registerWorker();if(reg?.waiting){reg.waiting.postMessage('SKIP_WAITING');await new Promise(resolve=>{const timer=setTimeout(resolve,10000);navigator.serviceWorker.addEventListener('controllerchange',()=>{clearTimeout(timer);resolve()},{once:true})})}if(gameOpen()){pendingReload=true;updating=false;hidePrompt();return}if(latest){try{localStorage.setItem('khalifa-installed-version',latest)}catch{}}await reloadAfterUpdate()}catch(e){log('update failed',e);updating=false;if(prompt){prompt.disabled=false;prompt.textContent='تعذر التحديث · حاول مرة أخرى'}}}
window.khalifaManualUpdate=applyLatest;
if('serviceWorker'in navigator){navigator.serviceWorker.addEventListener('controllerchange',()=>{if(!hadController)return;if(gameOpen()){pendingReload=true;return}void reloadAfterUpdate()})}
const schedule=()=>{if(!gameOpen())void check()};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',schedule,{once:true});else schedule();
setInterval(schedule,10000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')schedule()});
window.addEventListener('focus',schedule);window.addEventListener('pageshow',schedule);
})();