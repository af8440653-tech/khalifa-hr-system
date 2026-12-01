(()=>{'use strict';
const meta=document.querySelector('meta[name="app-version"]');
const current=meta?.content||'0';
let latest=null,button=null;
function addButton(version){
 if(button||document.getElementById('khalifaUpdateButton'))return;
 latest=version;
 button=document.createElement('button');button.id='khalifaUpdateButton';button.type='button';button.textContent='تحديث البرنامج';
 Object.assign(button.style,{position:'fixed',bottom:'18px',left:'18px',zIndex:'10000',border:'0',borderRadius:'12px',padding:'12px 18px',background:'#d9ad5d',color:'#142238',font:'700 13px Cairo,Arial,sans-serif',boxShadow:'0 8px 25px #14223835',cursor:'pointer'});
 button.addEventListener('click',async()=>{
  button.disabled=true;button.textContent='جارٍ تطبيق التحديث...';
  try{
   if('serviceWorker'in navigator){const reg=await navigator.serviceWorker.getRegistration();if(reg)await reg.update()}
   const url=new URL(location.href);url.searchParams.set('app_update',latest);location.replace(url.toString());
  }catch(e){console.error('Khalifa update:',e);button.disabled=false;button.textContent='إعادة محاولة التحديث'}
 });
 document.body.appendChild(button);
}
async function check(){
 try{const res=await fetch('./version.json?check='+Date.now(),{cache:'no-store'});if(!res.ok)return;const data=await res.json();if(data.version&&data.version!==current)addButton(String(data.version))}
 catch(e){console.debug('Version check unavailable',e)}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',check,{once:true});else check();
setInterval(()=>{if(document.visibilityState==='visible')check()},90000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')check()});
})();