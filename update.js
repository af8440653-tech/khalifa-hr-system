(()=>{'use strict';
const meta=document.querySelector('meta[name="app-version"]');
const current=meta?.content||'0';
const VERSION_KEY='khalifa-installed-version';
const frame=()=>document.getElementById('gameRoomIframe');
const gameOpen=()=>{let activeAt=0;try{activeAt=Number(sessionStorage.getItem('khalifa-game-active')||0)}catch{}if(activeAt&&Date.now()-activeAt<2*60*60*1000)return true;const f=frame(),w=document.getElementById('gameRoomFrame');if(!f||!w||w.classList.contains('hidden'))return false;const s=f.getAttribute('src')||'';return !!s&&s!=='about:blank'};
let latest='',checking=false,updating=false,prompt=null,registrationPromise=null;
const log=(...a)=>console.info('[Khalifa updater]',...a);
function knownVersion(){try{return localStorage.getItem(VERSION_KEY)||current}catch{return current}}
function setKnownVersion(v){try{localStorage.setItem(VERSION_KEY,v)}catch{}}
async function registerWorker(){if(!('serviceWorker'in navigator))return null;if(!registrationPromise)registrationPromise=navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(async r=>{await r.update().catch(e=>log('worker update',e));return r}).catch(e=>{registrationPromise=null;throw e});return registrationPromise}
async function publishedVersion(){const r=await fetch('./version.json?check='+Date.now(),{cache:'no-store'});if(!r.ok)throw Error('تعذر قراءة رقم الإصدار');const d=await r.json();return String(d.version||'')}
function showPrompt(){if(prompt||!document.body||gameOpen())return;prompt=document.createElement('button');prompt.type='button';prompt.className='khalifa-update-prompt';prompt.textContent='تحديث جديد متاح · تحديث البرنامج';prompt.setAttribute('aria-label','تحديث برنامج الخليفة');prompt.addEventListener('click',()=>window.khalifaManualUpdate());document.body.appendChild(prompt)}
function hidePrompt(){if(prompt){prompt.remove();prompt=null}}
async function check(){if(checking||updating||document.visibilityState==='hidden'||gameOpen())return;checking=true;try{const remote=await publishedVersion();if(!remote)return;latest=remote;const reg=await registerWorker();if(remote!==knownVersion()||reg?.waiting){showPrompt()}else hidePrompt()}catch(e){log('version check failed',e)}finally{checking=false}}
async function activateWorker(){const reg=await registerWorker();if(!reg)return;let worker=reg.waiting;if(worker){worker.postMessage('SKIP_WAITING');await new Promise(resolve=>{let done=false;const finish=()=>{if(done)return;done=true;clearTimeout(timer);worker.removeEventListener('statechange',changed);resolve()};const changed=()=>{if(worker.state==='activated'||worker.state==='redundant')finish()};const timer=setTimeout(finish,12000);worker.addEventListener('statechange',changed)})}await navigator.serviceWorker.ready}
async function applyLatest(){if(updating||gameOpen())return;updating=true;if(prompt){prompt.disabled=true;prompt.textContent='جارٍ تحديث البرنامج...'}try{await activateWorker();if(gameOpen()){updating=false;hidePrompt();return}if(latest)setKnownVersion(latest);const url=new URL(location.href);url.searchParams.set('__khalifa_release',latest||Date.now());url.searchParams.set('__reload',Date.now());location.replace(url.href)}catch(e){log('update failed',e);updating=false;if(prompt){prompt.disabled=false;prompt.textContent='تعذر التحديث · حاول مرة أخرى'}}}
window.khalifaManualUpdate=applyLatest;
const schedule=()=>{if(!gameOpen())void check()};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',schedule,{once:true});else schedule();
setInterval(schedule,10000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')schedule()});
window.addEventListener('focus',schedule);window.addEventListener('pageshow',schedule);
})();