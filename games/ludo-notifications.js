(()=>{'use strict';
const re=/\[LUDO:([0-9a-f-]{36})\]/i;
function scan(){
 document.querySelectorAll('#notificationsList article,#employeeOfficeNotifications article,#employeeOfficeNotifications>div').forEach(card=>{
  const m=(card.textContent||'').match(re);if(!m||card.querySelector('[data-open-ludo]'))return;
  let actions=card.querySelector('.notification-actions');
  if(!actions){actions=document.createElement('div');actions.className='notification-actions';card.appendChild(actions)}
  const b=document.createElement('button');b.type='button';b.className='action';b.textContent='فتح دعوة ليدو';b.dataset.openLudo=m[1];actions.appendChild(b);
 });
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-open-ludo]');if(!b)return;
 const nav=document.querySelector('[data-page="gamesRoom"]');if(nav)nav.click();
 const id=b.dataset.openLudo;
 setTimeout(()=>{
  const launcher=document.getElementById('gameRoomLauncher'),frame=document.getElementById('gameRoomFrame'),iframe=document.getElementById('gameRoomIframe');
  if(launcher)launcher.classList.add('hidden');if(frame)frame.classList.remove('hidden');
  if(iframe){iframe.title='لعبة ليدو - الخليفة';iframe.src='./games/ludo.html#invite='+encodeURIComponent(id)}
 },100);
});
const start=()=>{scan();if(document.body)new MutationObserver(scan).observe(document.body,{childList:true,subtree:true})};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();