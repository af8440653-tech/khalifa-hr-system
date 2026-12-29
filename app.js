(()=>{'use strict';
const $=id=>document.getElementById(id);let sb,profile,role='employee',toastTimer,presenceChannel=null,employeeNotificationsChannel=null,managerNotificationsChannel=null,appOpening=false,appUserId='';const onlineEmployees=new Set();let employeeGroupChatChannel=null,employeeGroupChatLoading=false,employeeRazanHistoryLoading=false,employeeRazanVoiceMode=false,employeeRazanRecognition=null;const KHALIFA_VAPID_PUBLIC_KEY='BNMsZk88igsCHZPfKzP6iWagPxUDmsiqQyIOYqlR0HdDd-muHebQ7kv6P1y2qQgk7lEp8Ir19L8U4XNu__f_uGc';let khalifaPushPublicKey=KHALIFA_VAPID_PUBLIC_KEY;
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo'}).format(new Date());
const cairoMinutes=()=>{const p=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Cairo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date());return Number(p.find(x=>x.type==='hour').value)*60+Number(p.find(x=>x.type==='minute').value)};
const cairoFriday=()=>new Intl.DateTimeFormat('en-US',{weekday:'long',timeZone:'Africa/Cairo'}).format(new Date())==='Friday';
function updateFridayAttendanceNotice(elementId,employeeId){const notice=$(elementId);if(!notice)return;const friday=cairoFriday(),key='khalifa-friday-attendance-notice-'+employeeId+'-'+today();if(!friday){notice.hidden=true;return}let dismissed=false;try{dismissed=localStorage.getItem(key)==='1'}catch{}notice.hidden=dismissed;if(!dismissed)notice.onclick=()=>{try{localStorage.setItem(key,'1')}catch{}notice.hidden=true}}

const money=n=>Number(n||0).toLocaleString('ar-EG',{maximumFractionDigits:2})+' ج.م';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date=s=>s?new Date(s+'T12:00:00').toLocaleDateString('ar-EG'):'—';
const time=s=>s?new Date(s).toLocaleTimeString('ar-EG',{hour:'2-digit',minute:'2-digit',timeZone:'Africa/Cairo'}):'—';
const values=f=>Object.fromEntries(new FormData(f));
function temporaryPassword(){const bytes=crypto.getRandomValues(new Uint8Array(12));let out=String(1+(bytes[0]%9));for(let i=1;i<12;i++)out+=String(bytes[i]%10);return out}
const manager=()=>['admin','hussein'].includes(role);
function refreshOnlineEmployees(){if(!presenceChannel)return;onlineEmployees.clear();Object.values(presenceChannel.presenceState()).flat().forEach(client=>{if(client.employeeId)onlineEmployees.add(String(client.employeeId))});if(manager()&&$('employees')&&!$('employees').classList.contains('hidden'))void employees()}
function connectEmployeePresence(){if(!sb||!profile||presenceChannel)return;const channel=sb.channel('khalifa-employee-presence',{config:{presence:{key:String(profile.id)}}});presenceChannel=channel;if(manager()){channel.on('presence',{event:'sync'},refreshOnlineEmployees).on('presence',{event:'join'},refreshOnlineEmployees).on('presence',{event:'leave'},refreshOnlineEmployees);channel.subscribe(status=>{if(status==='SUBSCRIBED')refreshOnlineEmployees();else if(['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(status)){onlineEmployees.clear();if($('employees')&&!$('employees').classList.contains('hidden'))void employees()}})}else{channel.subscribe(async status=>{if(status==='SUBSCRIBED'){const {error}=await channel.track({employeeId:String(profile.id),name:profile.name,startedAt:new Date().toISOString()});if(error)console.error('Presence track failed:',error)}else if(['CHANNEL_ERROR','TIMED_OUT'].includes(status))console.warn('Employee presence connection:',status)})}}
function toast(msg){$('toast').textContent=msg;$('toast').style.display='block';clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').style.display='none',3500)}
function fail(e){console.error(e);toast(e?.message||'حصل خطأ. حاول مرة تانية.')}
async function rows(q){const {data,error}=await q;if(error)throw error;return data||[]}
const titles={dashboard:['الرئيسية','مساحة العمل','إدارة الفريق والملف الشخصي.'],employeeOffice:['مكتبي','مكتبك الشخصي','الحضور والطلبات والإشعارات الخاصة بحسابك.'],employees:['الموظفون','إدارة فريق العمل','إنشاء حسابات الموظفين ومتابعتها.'],attendance:['الحضور والانصراف','تسجيل يوم العمل','سجل الحضور والانصراف الخاص بحسابك.'],loans:['السلف','السلف والمستحقات','طلبات السلف ومراجعتها.'],permissions:['طلبات الإجازة','طلب إجازة','متابعة طلبات الإجازة.'],reports:['التقارير','تقارير العمل','ملخص الحضور خلال الأسبوع.'],gamesRoom:['غرفة الألعاب','غرفة الألعاب','العب XO مع الكمبيوتر أو مع زملائك وشاهد المباريات الجارية.'],companyChat:['محادثات الشركة','محادثات الشركة','تواصل مع الموظفين في المحادثات الجماعية والخاصة.']};
function showGamesRoom(){try{sessionStorage.removeItem('khalifa-game-active')}catch{}const launcher=$('gameRoomLauncher'),frame=$('gameRoomFrame');if(launcher)launcher.classList.remove('hidden');if(frame)frame.classList.add('hidden')}
function openGameInFrame(path,title){const launcher=$('gameRoomLauncher'),frame=$('gameRoomFrame'),iframe=$('gameRoomIframe');if(!iframe||!frame)return;try{const gameState={path,title,at:Date.now()};sessionStorage.setItem('khalifa-active-game',JSON.stringify(gameState));sessionStorage.setItem('khalifa-game-active',String(Date.now()));if(profile?.username==='ahmed.tiger')localStorage.setItem('khalifa-ahmed-game-pilot',JSON.stringify(gameState))}catch{}if(launcher)launcher.classList.add('hidden');frame.classList.remove('hidden');iframe.title=title;iframe.allow=String(path).includes('ludo.html')?'microphone; autoplay':'autoplay';if(!iframe.dataset.sessionBridge){window.addEventListener('message',async event=>{if(event.origin!==location.origin||event.source!==iframe.contentWindow)return;if(event.data?.type==='KHALIFA_GAME_READY'){try{const {data:{session},error}=await sb.auth.getSession();if(error)throw error;iframe.contentWindow?.postMessage({type:'KHALIFA_GAME_SESSION',session:session?{access_token:session.access_token,refresh_token:session.refresh_token}:null},location.origin)}catch(error){console.warn('Game session handoff:',error);iframe.contentWindow?.postMessage({type:'KHALIFA_GAME_SESSION',session:null},location.origin)}}});iframe.dataset.sessionBridge='1'}const target=new URL(path,location.href);target.searchParams.set('release','V1.10.9');if(profile?.username==='ahmed.tiger'&&String(path).includes('xo.html'))target.searchParams.set('pilot','ahmed-tiger-v1');if(iframe.src!==target.href)iframe.src=target.href;else iframe.contentWindow?.postMessage({type:'KHALIFA_GAME_READY'},location.origin)}
function employeeDisplayTitle(){return profile?.role==='employee'&&((profile.username||'').toLowerCase()==='ahmed.gamil'||profile.name==='أحمد جميل')?'رئيس مجلس الإدارة':'صنايعي'}
function go(page){if(page!=='employeeOffice'){closeEmployeeGroupChat();if(!$('employeeRazanChatPanel')?.classList.contains('hidden')){stopEmployeeRazanVoice();void clearEmployeeRazanSession()}}if(['attendance','loans','cashWithdrawal','permissions'].includes(page)&&manager())return;if((page==='employees'||page==='reports'||page==='companyChat')&&!manager())return;if(page==='employeeOffice'&&manager())return;if(page==='gamesRoom'&&manager())return;if(page==='dashboard'&&!manager())return;if(page==='reports')return;document.querySelectorAll('.page').forEach(x=>x.classList.add('hidden'));$(page).classList.remove('hidden');document.querySelectorAll('[data-page]').forEach(x=>x.classList.toggle('active',x.dataset.page===page));const t=titles[page]||['سحب سلفة','سحب سلفة فودافون كاش','طلب مستقل عبر فودافون كاش'];$('crumbPage').textContent=t[0];$('pageTitle').textContent=t[1];$('pageSubtitle').textContent=t[2];({dashboard,employeeOffice,employees,attendance,loans,cashWithdrawal:cashWithdrawals,permissions,reports,gamesRoom:showGamesRoom}[page]||(()=>{}))()}

function closeEmployeeGroupChat(){if(employeeGroupChatChannel&&sb){sb.removeChannel(employeeGroupChatChannel);employeeGroupChatChannel=null}employeeGroupChatLoading=false}
async function clearEmployeeRazanSession(){
 if(manager()||!sb)return;
 try{
  const {data,error}=await sb.functions.invoke('razan-chat',{body:{action:'clear_history'}});
  if(error)throw error;
  if(!data?.success)throw Error(data?.error||'تعذر تنظيف المحادثة.');
  const host=$('employeeRazanMessages');if(host)host.innerHTML='';
  const welcome=$('imanGptWelcome');if(welcome)welcome.style.display='block';
  return data;
 }catch(e){console.warn('Atef chat cleanup:',e);return {success:false}}
}
async function showEmployeeChatHome(){if(!$('employeeRazanChatPanel')?.classList.contains('hidden')){stopEmployeeRazanVoice();await clearEmployeeRazanSession()}closeEmployeeGroupChat();$('employeeChatHome')?.classList.add('hidden');$('employeeRazanChatPanel')?.classList.add('hidden');$('employeeWhatsappChatPanel')?.classList.add('hidden');$('employeeChatError').textContent=''}
async function openEmployeeChat(kind){
 if(manager()||profile?.role!=='employee')return;
 const target=kind==='razan'?'employeeRazanChatPanel':'employeeWhatsappChatPanel';
 const isOpen=!$(target)?.classList.contains('hidden');
 if(isOpen){await showEmployeeChatHome();return}
 $('employeeChatHome')?.classList.add('hidden');$('employeeWhatsappChatPanel')?.classList.toggle('hidden',kind!=='whatsapp');$('employeeRazanChatPanel')?.classList.toggle('hidden',kind!=='razan');$('employeeChatError').textContent='';
 closeEmployeeGroupChat();
 if(kind==='razan'){await loadEmployeeRazanHistory();await loadEmployeePrayerTimes();$('employeeRazanMessage')?.focus()}
}
function employeeChatTime(value){return value?new Date(value).toLocaleTimeString('ar-EG',{hour:'2-digit',minute:'2-digit',timeZone:'Africa/Cairo'}):''}
async function renderEmployeeGroupMessages(items){
 const host=$('employeeGroupMessages');if(!host)return;
 const rendered=await Promise.all((items||[]).map(async m=>{
  let image='';
  if(m.image_path){try{const {data,error}=await sb.storage.from('employee-chat-images').createSignedUrl(m.image_path,3600);if(!error&&data?.signedUrl)image='<a class="employee-chat-image-link" href="'+esc(data.signedUrl)+'" target="_blank" rel="noopener"><img src="'+esc(data.signedUrl)+'" alt="صورة مرسلة في الحريفة" loading="lazy"></a>'}catch{}}
  const mine=String(m.sender_employee_id)===String(profile?.id);
  const avatar=m.sender_avatar_url?'<img src="'+esc(m.sender_avatar_url)+'" alt="">':esc((m.sender_name||'خ').trim().charAt(0)||'خ');
  return '<article class="employee-chat-message '+(mine?'mine':'')+'"><div class="employee-chat-message-avatar">'+avatar+'</div><div class="employee-chat-message-body"><div class="employee-chat-message-meta"><b>'+esc(m.sender_name||'موظف')+'</b><time>'+employeeChatTime(m.created_at)+'</time></div>'+(m.content?'<p>'+esc(m.content).replace(/\n/g,'<br>')+'</p>':'')+image+'</div></article>';
 }));
 host.innerHTML=rendered.join('')||'<div class="empty">لسه مفيش رسائل. ابدأ أول كلام مع الفريق.</div>';host.scrollTop=host.scrollHeight;
}
async function loadEmployeeGroupMessages(){
 if(manager()||!sb)return;
 try{employeeGroupChatLoading=true;$('employeeGroupMessages').innerHTML='<div class="empty">تحميل رسائل الحريفة...</div>';
  const items=await rows(sb.from('chat_messages').select('id,sender_employee_id,sender_name,sender_avatar_url,content,image_path,created_at').order('created_at',{ascending:false}).limit(80));
  await renderEmployeeGroupMessages(items.reverse());
 }catch(e){$('employeeChatError').textContent=e.message||'تعذر تحميل الحريفة.'}finally{employeeGroupChatLoading=false}
}
function connectEmployeeGroupChat(){
 if(!sb||!profile||manager()||employeeGroupChatChannel)return;
 employeeGroupChatChannel=sb.channel('khalifa-company-chat-room').on('postgres_changes',{event:'INSERT',schema:'public',table:'chat_messages'},()=>{if(!$('employeeGroupChatPanel')?.classList.contains('hidden'))void loadEmployeeGroupMessages()}).subscribe(status=>{if(['CHANNEL_ERROR','TIMED_OUT'].includes(status))console.warn('Company chat realtime:',status)});
}
async function sendEmployeeGroupMessage(event){
 event.preventDefault();if(manager()||!sb)return;
 const input=$('employeeGroupMessage'),fileInput=$('employeeGroupImage'),button=$('employeeGroupChatForm')?.querySelector('button[type="submit"]');
 const content=(input?.value||'').trim(),file=fileInput?.files?.[0];if(!content&&!file)return;
 if(content.length>2000)throw Error('الرسالة طويلة جدًا.');
 if(file&&(!['image/jpeg','image/png','image/webp','image/gif'].includes(file.type)||file.size>5*1024*1024))throw Error('اختار صورة JPG أو PNG أو WEBP أو GIF لا تتجاوز 5 ميجابايت.');
 if(button)button.disabled=true;
 try{
  let imagePath=null;
  if(file){let uploadFile=file;if(file.type!=='image/gif')uploadFile=await prepareAvatarFile(file);const ext=uploadFile.type==='image/gif'?'gif':'jpg';imagePath=profile.id+'/'+Date.now()+'-'+Math.random().toString(36).slice(2,8)+'.'+ext;const up=await sb.storage.from('employee-chat-images').upload(imagePath,uploadFile,{contentType:uploadFile.type,upsert:false});if(up.error)throw up.error}
  const {error}=await sb.from('chat_messages').insert({content,image_path:imagePath});if(error)throw error;
  input.value='';if(fileInput)fileInput.value='';$('employeeGroupImageName').textContent='';await loadEmployeeGroupMessages();
 }catch(e){$('employeeChatError').textContent=e.message||'تعذر إرسال الرسالة.';fail(e)}finally{if(button)button.disabled=false}
}
async function loadEmployeeRazanHistory(){
 if(manager()||!sb||employeeRazanHistoryLoading)return;
 employeeRazanHistoryLoading=true;
 try{
  const {data,error}=await sb.functions.invoke('razan-chat',{body:{action:'history'}});
  if(error)throw error;if(!data?.success)throw Error(data?.error||'تعذر تحميل محادثة عاطف.');
  const host=$('employeeRazanMessages');const welcome=$('imanGptWelcome');if(welcome)welcome.style.display=(data.messages||[]).length?'none':'block';host.innerHTML=(data.messages||[]).map(m=>{const assistant=m.role!=='user';const avatar=assistant?'<img src="'+"./assets/assets/atef.jpg"+'" alt="عاطف">':esc((profile?.name||'أ').trim().charAt(0)||'أ');return '<article class="razan-message '+(assistant?'razan-assistant':'razan-user')+'"><div class="razan-message-avatar '+(assistant?'iman-message-avatar':'employee-message-avatar')+'">'+avatar+'</div><div class="razan-message-content"><div class="razan-message-label">'+(assistant?'عاطف':'أنت')+'</div><p>'+esc(m.content).replace(/\n/g,'<br>')+'</p><time>'+employeeChatTime(m.created_at)+'</time></div></article>'}).join('')||'<div class="razan-welcome"><span>🌙</span><b>السلام عليكم يا '+esc(profile?.name||'صاحبي')+'</b><p>أنا عاطف، موجودة أساعدك وأسمعك. عامل إيه النهارده؟ وطمنتني صليت؟</p></div>';
  host.scrollTop=host.scrollHeight;
 }catch(e){$('employeeChatError').textContent=e.message||'تعذر تحميل محادثة عاطف.'}finally{employeeRazanHistoryLoading=false}
}
async function loadEmployeePrayerTimes(){
 const host=$('employeePrayerTimes');if(!host||manager())return;
 try{const {data,error}=await sb.functions.invoke('razan-chat',{body:{action:'prayer_times'}});if(error)throw error;const t=data?.timings;if(!t){host.textContent='مواقيت الصلاة غير متاحة الآن.';return}
 host.innerHTML='<b>مواقيت الصلاة · الجيزة</b><span>الفجر '+esc(t.fajr)+'</span><span>الظهر '+esc(t.dhuhr)+'</span><span>العصر '+esc(t.asr)+'</span><span>المغرب '+esc(t.maghrib)+'</span><span>العشاء '+esc(t.isha)+'</span>';
 }catch{host.textContent='مواقيت الصلاة غير متاحة الآن.'}
}
function playEmployeeRazanAudio(base64,mimeType='audio/wav'){
 try{const raw=atob(base64),bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);const url=URL.createObjectURL(new Blob([bytes],{type:mimeType}));const audio=new Audio(url);audio.onended=()=>{URL.revokeObjectURL(url);if(employeeRazanVoiceMode)setTimeout(startEmployeeRazanVoice,350)};audio.onerror=()=>{URL.revokeObjectURL(url);speakEmployeeRazan($('employeeRazanMessages')?.querySelector('.razan-assistant:last-child p')?.textContent||'')};audio.play().catch(()=>{URL.revokeObjectURL(url);speakEmployeeRazan($('employeeRazanMessages')?.querySelector('.razan-assistant:last-child p')?.textContent||'')});}catch{const fallback=$('employeeRazanMessages')?.querySelector('.razan-assistant:last-child p')?.textContent||'';speakEmployeeRazan(fallback)}
}
function speakEmployeeRazan(text){
 if(!('speechSynthesis'in window)||!text)return;window.speechSynthesis.cancel();
 const utterance=new SpeechSynthesisUtterance(String(text).slice(0,5000));utterance.lang='ar-EG';utterance.rate=.94;utterance.pitch=.82;
 const voices=window.speechSynthesis.getVoices()||[];utterance.voice=voices.find(v=>/^ar(-|_)?EG/i.test(v.lang))||voices.find(v=>/^ar/i.test(v.lang))||null;utterance.onend=()=>{if(employeeRazanVoiceMode)setTimeout(startEmployeeRazanVoice,500)};window.speechSynthesis.speak(utterance);
}
function stopEmployeeRazanVoice(){
 employeeRazanVoiceMode=false;if(employeeRazanRecognition){try{employeeRazanRecognition.stop()}catch{}employeeRazanRecognition=null}
 if('speechSynthesis'in window)window.speechSynthesis.cancel();const b=$('employeeRazanVoiceButton');if(b){b.classList.remove('is-listening');b.textContent='محادثة مباشرة'}
}
function startEmployeeRazanVoice(){
 const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR||!('speechSynthesis'in window)){toast('التحدث الصوتي غير مدعوم هنا. استخدم Chrome حديثًا وفعّل الميكروفون.');return}
 if(employeeRazanRecognition){try{employeeRazanRecognition.stop()}catch{}}
 employeeRazanVoiceMode=true;const rec=new SR();employeeRazanRecognition=rec;rec.lang='ar-EG';rec.continuous=false;rec.interimResults=false;rec.maxAlternatives=1;
 const b=$('employeeRazanVoiceButton');if(b){b.classList.add('is-listening');b.textContent='جاري الاستماع...'}
 rec.onresult=ev=>{const words=Array.from(ev.results||[]).map(x=>x[0]?.transcript||'').join(' ').trim();if(words){const input=$('employeeRazanMessage');if(input){input.value=words;input.form?.requestSubmit()}}};
 rec.onerror=ev=>{if(ev.error!=='no-speech'&&ev.error!=='aborted')toast('تعذر سماع الصوت. راجع إذن الميكروفون.')};
 rec.onend=()=>{if(employeeRazanRecognition===rec)employeeRazanRecognition=null;if(employeeRazanVoiceMode&&!window.speechSynthesis.speaking)setTimeout(()=>{if(employeeRazanVoiceMode&&!employeeRazanRecognition)startEmployeeRazanVoice()},700);const x=$('employeeRazanVoiceButton');if(x){x.classList.toggle('is-listening',employeeRazanVoiceMode);x.textContent=employeeRazanVoiceMode?'المحادثة الصوتية نشطة':'محادثة مباشرة'}};
 try{rec.start()}catch{employeeRazanVoiceMode=false;toast('تعذر تشغيل الميكروفون. حاول مرة أخرى.')}
}

async function sendEmployeeRazanMessage(event){
 event.preventDefault();if(manager()||!sb)return;
 const input=$('employeeRazanMessage'),button=$('employeeRazanChatForm')?.querySelector('button[type="submit"]'),message=(input?.value||'').trim();if(!message)return;
 if(message.length>2000)throw Error('الرسالة طويلة جدًا.');
 const host=$('employeeRazanMessages');input.value='';if(button)button.disabled=true;
 const pending=document.createElement('article');pending.className='razan-message razan-user';pending.innerHTML='<div class="razan-message-avatar employee-message-avatar">'+esc((profile?.name||'أ').trim().charAt(0)||'أ')+'</div><div class="razan-message-content"><div class="razan-message-label">أنت</div><p></p></div>';pending.querySelector('p').textContent=message;host.appendChild(pending);
 const typing=document.createElement('div');typing.className='razan-typing';typing.textContent='عاطف بتكتب لك...';host.appendChild(typing);host.scrollTop=host.scrollHeight;
 try{
  const {data,error}=await sb.functions.invoke('razan-chat',{body:{message,voice:employeeRazanVoiceMode}});
  if(error){let detail='تعذر الاتصال بعاطف.';try{const payload=await error.context.json();detail=payload.error||detail}catch{}throw Error(detail)}
  if(!data?.success)throw Error(data?.error||'عاطف مش قادرة ترد دلوقتي.');
  await loadEmployeeRazanHistory();
  if(employeeRazanVoiceMode&&data.answer){if(data.audio)playEmployeeRazanAudio(data.audio,data.audioMimeType||'audio/wav');else speakEmployeeRazan(data.answer)}
  if(data.memoryUpdated)toast('عاطف حدّثت ذاكرتها واحتفظت بالمعلومات المهمة فقط.');
 }catch(e){typing.remove();$('employeeChatError').textContent=e.message||'حصل خطأ في المحادثة.';fail(e);if(input)input.value=message}
 finally{if(button)button.disabled=false}
}
document.addEventListener('click',e=>{
 const chat=e.target.closest('[data-employee-chat]');if(chat){void openEmployeeChat(chat.dataset.employeeChat);return}
 if(e.target.closest('[data-chat-back]')){void showEmployeeChatHome();return}
 if(e.target.closest('#employeeRazanVoiceButton')){startEmployeeRazanVoice();return}
 if(e.target.closest('#employeeRazanStopVoice')){stopEmployeeRazanVoice();return}
 const emoji=e.target.closest('[data-chat-emoji]');if(emoji){const target=$('employeeGroupChatPanel')&&!$('employeeGroupChatPanel').classList.contains('hidden')?$('employeeGroupMessage'):$('employeeRazanMessage');if(target){target.value+=(emoji.dataset.chatEmoji||'😊');target.focus()}return}
});
document.addEventListener('submit',e=>{
 if(e.target?.id==='employeeGroupChatForm'){void sendEmployeeGroupMessage(e);return}
 if(e.target?.id==='employeeRazanChatForm'){void sendEmployeeRazanMessage(e);return}
});
document.addEventListener('change',e=>{if(e.target?.id==='employeeGroupImage')$('employeeGroupImageName').textContent=e.target.files?.[0]?.name||''});
document.addEventListener('input',e=>{if(e.target?.id==='employeeRazanMessage'){e.target.style.height='auto';e.target.style.height=Math.min(e.target.scrollHeight,180)+'px'}});
document.addEventListener('keydown',e=>{
 if(e.target?.id==='employeeGroupMessage'||e.target?.id==='employeeRazanMessage'){
  if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();e.target.form?.requestSubmit()}
 }
});

// Keep Android/browser Back inside the employee app and return to "مكتبي".
function resetEmployeeViewOnPhoneBack(){
 if(role!=='employee'||!profile||$('app')?.classList.contains('hidden'))return;
 try{history.pushState({khalifaEmployeeHome:true},'',location.href)}catch{}
 if(!$('employeeRazanChatPanel')?.classList.contains('hidden')){stopEmployeeRazanVoice();void clearEmployeeRazanSession()}
 closeEmployeeGroupChat();
 $('employeeChatHome')?.classList.add('hidden');
 $('employeeGroupChatPanel')?.classList.add('hidden');
 $('employeeRazanChatPanel')?.classList.add('hidden');
 go('employeeOffice');
}
window.addEventListener('popstate',resetEmployeeViewOnPhoneBack);


async function loadNotifications(){
 try{
  const items=await rows(sb.from('notifications').select('id,title,body,kind,read_at,created_at,request_id,permission_request_id').eq('employee_id',profile.id).order('created_at',{ascending:false}).limit(50));
  let pendingLoans=[],pendingPermissions=[];
  if(manager()){
   [pendingLoans,pendingPermissions]=await Promise.all([
    rows(sb.from('loans').select('id,employee_id,amount,reason,created_at,employee:employees!loans_employee_id_fkey(name)').eq('status','pending').in('transaction_type',['loan','cash_withdrawal']).order('created_at',{ascending:false}).limit(50)),
    rows(sb.from('permissions').select('id,employee_id,from_day,to_day,permission_date,from_time,to_time,reason,created_at,employee:employees!permissions_employee_id_fkey(name)').eq('status','pending').order('created_at',{ascending:false}).limit(50))
   ]);
  }
  const usedLoans=new Set(),usedPermissions=new Set();
  const visibleItems=manager()?items.filter(n=>{if(['loan_request','loans','loan','cash_withdrawal_request'].includes(n.kind))return pendingLoans.some(x=>n.request_id===x.id||(!n.request_id&&n.body?.includes(x.employee?.name||'')&&n.body.includes(Number(x.amount).toFixed(2))));if(['permissions','leave_request'].includes(n.kind))return pendingPermissions.some(x=>n.permission_request_id===x.id||(!n.permission_request_id&&n.body?.includes(x.employee?.name||'')&&((x.permission_date&&n.body.includes(x.permission_date))||(x.from_day&&n.body.includes(x.from_day)&&(!x.to_day||n.body.includes(x.to_day))))));return true}):items;
  const html=visibleItems.map(n=>{
   let loan=null,leave=null;
   if(manager()&&['loan_request','loans','loan'].includes(n.kind))loan=pendingLoans.find(x=>n.request_id&&x.id===n.request_id)||pendingLoans.find(x=>!usedLoans.has(x.id)&&n.body.includes(x.employee?.name||'')&&n.body.includes(Number(x.amount).toFixed(2)));
   if(manager()&&['permissions','leave_request'].includes(n.kind))leave=pendingPermissions.find(x=>n.permission_request_id&&x.id===n.permission_request_id)||pendingPermissions.find(x=>!n.permission_request_id&&n.body?.includes(x.employee?.name||'')&&((x.permission_date&&n.body.includes(x.permission_date))||(x.from_day&&n.body.includes(x.from_day)&&(!x.to_day||n.body.includes(x.to_day)))));
   if(loan){usedLoans.add(loan.id);return '<article id="notification-'+n.id+'" class="notification-item unread loan-request-notification"><div class="notification-dot"></div><div class="notification-content"><b>'+esc(n.title||'طلب سلفة جديد')+'</b><p>'+esc(n.body)+'</p><small>'+new Date(n.created_at).toLocaleString('ar-EG',{timeZone:'Africa/Cairo'})+'</small></div><div class="notification-actions"><button class="action approve-action" data-review="'+(loan.transaction_type==='cash_withdrawal'?'cash_withdrawal':'loan')+'" data-id="'+loan.id+'" data-notification-id="'+n.id+'">موافقة</button><button class="action reject-action" data-review="loan" data-id="'+loan.id+'" data-notification-id="'+n.id+'" data-status="rejected">رفض</button></div></article>'}
   if(leave){usedPermissions.add(leave.id);return '<article id="notification-'+n.id+'" class="notification-item unread loan-request-notification"><div class="notification-dot"></div><div class="notification-content"><b>'+esc(n.title||'طلب إجازة جديد')+'</b><p>'+esc(n.body)+'</p><small>'+new Date(n.created_at).toLocaleString('ar-EG',{timeZone:'Africa/Cairo'})+'</small></div><div class="notification-actions"><button class="action approve-action" data-review="permission" data-id="'+leave.id+'" data-notification-id="'+n.id+'" data-status="approved">موافقة</button><button class="action reject-action" data-review="permission" data-id="'+leave.id+'" data-notification-id="'+n.id+'" data-status="rejected">رفض</button></div></article>'}
   return '<article id="notification-'+n.id+'" class="notification-item '+(n.read_at?'read':'unread')+'"><div class="notification-dot"></div><div class="notification-content"><b>'+esc(n.title)+'</b><p>'+esc(n.body)+'</p><small>'+new Date(n.created_at).toLocaleString('ar-EG',{timeZone:'Africa/Cairo'})+'</small></div><div class="notification-actions">'+(n.read_at?'':'<button class="action" data-notification-read="'+n.id+'">تمت القراءة</button>')+(role==='hussein'?'<button class="action notification-delete" type="button" data-notification-delete="'+n.id+'">حذف الإشعار</button>':'')+'</div></article>';
  }).join('');
  const missingLoans=pendingLoans.filter(x=>!usedLoans.has(x.id)).map(x=>'<article class="notification-item unread loan-request-notification"><div class="notification-dot"></div><div class="notification-content"><b>طلب سلفة جديد</b><p>طلب سلفة من '+esc(x.employee?.name||'موظف')+' بقيمة '+money(x.amount)+' · '+esc(x.reason||'')+'</p><small>'+new Date(x.created_at).toLocaleString('ar-EG',{timeZone:'Africa/Cairo'})+'</small></div><div class="notification-actions"><button class="action approve-action" data-review="loan" data-id="'+x.id+'">موافقة</button><button class="action reject-action" data-review="loan" data-id="'+x.id+'" data-status="rejected">رفض</button></div></article>').join('');
  const missingLeaves=pendingPermissions.filter(x=>!usedPermissions.has(x.id)).map(x=>'<article class="notification-item unread loan-request-notification"><div class="notification-dot"></div><div class="notification-content"><b>طلب إجازة جديد</b><p>طلب إجازة من '+esc(x.employee?.name||'موظف')+' من '+esc(x.from_day||date(x.permission_date))+' إلى '+esc(x.to_day||date(x.permission_date))+' · '+esc(x.reason||'')+'</p><small>'+new Date(x.created_at).toLocaleString('ar-EG',{timeZone:'Africa/Cairo'})+'</small></div><div class="notification-actions"><button class="action approve-action" data-review="permission" data-id="'+x.id+'" data-status="approved">موافقة</button><button class="action reject-action" data-review="permission" data-id="'+x.id+'" data-status="rejected">رفض</button></div></article>').join('');
  $('notificationsList').innerHTML=html+missingLoans+missingLeaves||'<div class="empty">لا توجد إشعارات حتى الآن.</div>';
  const target=location.hash.slice(1);if(/^notification-[0-9a-f-]{36}$/i.test(target))setTimeout(()=>$(target)?.scrollIntoView({behavior:'smooth',block:'center'}),120);
 }catch(e){console.warn(e);$('notificationsList').innerHTML='<div class="empty">تعذر تحميل الإشعارات.</div>'}
}
async function dashboard(){try{await loadNotifications();$('welcomeTitle').textContent='أهلاً بيك، '+profile.name;$('profileJob').textContent=profile.job_title||'موظف';
 if(manager()){const e=await rows(sb.from('employees').select('id').eq('active',true));$('statEmployees').textContent=e.length;document.querySelector('.manager-stats')?.classList.remove('hidden');document.querySelectorAll('.employee-only').forEach(x=>x.classList.add('hidden'));}else{document.querySelector('.manager-stats')?.classList.add('hidden');document.querySelectorAll('.employee-only').forEach(x=>x.classList.remove('hidden'));}
 }catch(e){fail(e)}}
async function employeeOffice(){if(manager())return;try{if('serviceWorker'in navigator)navigator.serviceWorker.ready.then(reg=>reg.active?.postMessage('CLEAN_EXPIRED_HR_NOTIFICATIONS')).catch(()=>{});
 const [a,l,p,n]=await Promise.all([
  rows(sb.from('attendance').select('*').eq('employee_id',profile.id).order('work_date',{ascending:false}).limit(30)),
  rows(sb.from('loans').select('amount,reason,status,created_at,transaction_type').eq('employee_id',profile.id).order('created_at',{ascending:false}).limit(20)),
  rows(sb.from('permissions').select('from_day,to_day,permission_date,from_time,to_time,reason,status').eq('employee_id',profile.id).order('created_at',{ascending:false}).limit(20)),
  rows(sb.from('notifications').select('id,title,body,created_at,read_at').eq('employee_id',profile.id).neq('kind','prayer').order('created_at',{ascending:false}).limit(20))
 ]);
 const record=a.find(x=>x.work_date===today());
 const freshRazanNotifications=n.filter(x=>!((x.title||'').startsWith('عاطف:')||(x.title||'')==='رسالة تحفيزية من عاطف')||Date.now()-new Date(x.created_at).getTime()<86400000);
 $('employeeOfficeAvatar').innerHTML=profile.avatar_url?'<img src="'+esc(profile.avatar_url)+'" alt="صورة '+esc(profile.name)+'">':esc((profile.name||'خ').trim().charAt(0)||'خ');$('employeeOfficeWelcome').textContent='أهلاً بيك، '+profile.name;$('employeeOfficeJob').textContent=employeeDisplayTitle();
 $('employeeOfficeDate').textContent=new Date().toLocaleDateString('ar-EG',{weekday:'long',year:'numeric',month:'long',day:'numeric',timeZone:'Africa/Cairo'});
 $('employeeOfficePhoto').src=profile.avatar_url||DEFAULT_AVATAR;$('employeeOfficeAvatarLabel').textContent=profile.avatar_url?'تغيير صورتي الشخصية':'رفع صورتي الشخصية';$('employeeOfficeAvatarHint').textContent='تقدر تغيّر صورتك في أي وقت · JPG أو PNG أو WEBP · حتى 5 ميجابايت';
 const action=$('employeeOfficeAttendanceAction'),checkout=$('employeeOfficeCheckoutAction'),mins=cairoMinutes(),inside=mins>=600&&mins<900,friday=cairoFriday();action.dataset.id='';checkout.dataset.id=record?.check_out?'':(record?.id||'checkout');
 updateFridayAttendanceNotice('employeeOfficeFridayNotice',profile.id);
 action.disabled=friday||!!record?.check_in||(!record?.check_in&&!inside);action.textContent=friday?'إجازة أسبوعية':record?.check_in?'تم تسجيل الحضور':mins<600?'يفتح الساعة 10:00 صباحًا':mins>=900?'انتهى وقت تسجيل الحضور':'تسجيل الحضور';
 checkout.disabled=friday||mins<900||!!record?.check_out;checkout.textContent=record?.check_out?'تم تسجيل الانصراف':mins<900?'يفتح الساعة 3:00 مساءً':'تسجيل الانصراف';
 $('employeeOfficeAttendanceHint').textContent=record?.attendance_status==='absent'?(record.notes||'غياب'):record?.check_out?'تم تسجيل الحضور والانصراف لهذا اليوم.':record?.check_in?(record.notes|| (record.is_late?'يوم تأخير · وقت الحضور '+time(record.check_in):'تم تسجيل الحضور '+time(record.check_in)+'.')):(inside?'فعّل الموقع وسجّل من داخل مقر الشركة.':mins<600?'تسجيل الحضور يفتح الساعة 10:00 صباحًا.':'انتهى وقت تسجيل الحضور اليوم.');
 $('employeeOfficeAttendanceHistory').innerHTML=record?'<div class="employee-office-item"><b>سجل اليوم · '+date(record.work_date)+' · '+esc(record.check_out&&!record.check_in?'انصراف دون حضور':record.attendance_status==='absent'?'غياب':record.is_late?'متأخر':'حضور')+'</b><span>حضور '+time(record.check_in)+' · انصراف '+time(record.check_out)+(record.is_late?' · متأخر '+Number(record.late_minutes||0)+' دقيقة':'')+'</span>'+(record.notes?'<small>'+esc(record.notes)+'</small>':'')+'</div>':'<div class="empty">لا يوجد سجل حضور مسجل لليوم حتى الآن.</div>';
  $('employeeOfficeNotifications').innerHTML=freshRazanNotifications.map(x=>'<div class="employee-office-item notification-employee-item"><div><b>'+esc(x.title||'إشعار من الإدارة')+'</b><span>'+esc(x.body||'')+'</span><small>'+new Date(x.created_at).toLocaleString('ar-EG',{timeZone:'Africa/Cairo'})+'</small></div><button class="action notification-delete" type="button" data-notification-delete="'+x.id+'">حذف الإشعار</button></div>').join('')||'<div class="empty">لا توجد إشعارات.</div>';
 if('Notification'in window)$('employeeOfficeNotificationPermission').textContent=Notification.permission==='granted'?'إشعارات الصلاة مفعّلة.':Notification.permission==='denied'?'إشعارات الموقع مرفوضة من إعدادات المتصفح.':'فعّل الإشعارات لتصلك مواقيت الصلاة على الجهاز.';
 }catch(e){$('employeeOfficeError').textContent=e.message||'تعذر تحميل بيانات المكتب.';fail(e)}}
async function performEmployeeAttendanceAction(button,refreshOffice=false){
 if(manager()||!button)return;
 const isCheckout=!!button.dataset.id;
 button.disabled=true;
 try{
  if(isCheckout){
   const result=await sb.rpc('employee_check_out');
   if(result.error)throw result.error;
   toast('تم تسجيل الانصراف بوقت الضغط الفعلي');
  }else{
   if(cairoFriday())throw Error('النهارده الجمعة');
   const mins=cairoMinutes();
   if(mins<600||mins>=900)throw Error('تسجيل الحضور متاح من الساعة 10:00 صباحًا حتى 3:00 مساءً فقط.');
   if(!navigator.geolocation)throw Error('المتصفح لا يدعم تحديد الموقع. استخدم متصفحًا حديثًا وفعّل خدمة الموقع.');
   const hint=$('employeeOfficeAttendanceHint');
   if(hint)hint.textContent='جارٍ طلب إذن الموقع والتحقق من موقع مقر الشركة...';
   const position=await new Promise((resolve,reject)=>{
    navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:true,timeout:30000,maximumAge:60000});
   }).catch(error=>{
    if(error?.code===1)throw Error('إذن الموقع مرفوض. فعّل إذن الموقع للمتصفح من إعدادات الهاتف، ثم ارجع واضغط تسجيل الحضور مرة أخرى.');
    if(error?.code===2)throw Error('تعذر تحديد موقعك. شغّل GPS وتأكد من دقة الموقع ثم أعد المحاولة.');
    if(error?.code===3)throw Error('استغرق تحديد الموقع وقتًا طويلًا. تأكد من تشغيل GPS ثم أعد المحاولة.');
    throw error;
   });
   const result=await sb.rpc('employee_check_in',{p_latitude:position.coords.latitude,p_longitude:position.coords.longitude});
   if(result.error)throw result.error;
   toast('تم تسجيل الحضور بنجاح');
  }
  await attendance();
  if(refreshOffice)await employeeOffice();
 }catch(e){
  if(/خارج نطاق مقر الشركة|المسافة التقريبية/i.test(e?.message||''))toast('أنت خارج نطاق مقر الشركة. انتقل إلى مقر العمل ثم أعد المحاولة.');
  else fail(e);
  if(refreshOffice)await employeeOffice();
 }finally{
  if(!isCheckout){
   button.disabled=false;
   if(refreshOffice&&profile)await employeeOffice();
  }else if(refreshOffice&&profile)await employeeOffice();
 }
}
async function prepareAvatarFile(file){const bitmap=await createImageBitmap(file);const maxSide=1600,scale=Math.min(1,maxSide/Math.max(bitmap.width,bitmap.height));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));const ctx=canvas.getContext('2d',{alpha:false});ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();let blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.86));if(!blob)throw Error('تعذر تجهيز الصورة. جرّب صورة بصيغة JPG أو PNG أو WEBP.');if(blob.size>4.5*1024*1024)blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.68));if(!blob||blob.size>5*1024*1024)throw Error('الصورة كبيرة جدًا حتى بعد ضغطها. جرّب صورة أخرى.');const base=file.name&&file.name.lastIndexOf('.')>0?file.name.slice(0,file.name.lastIndexOf('.')):'avatar';return new File([blob],base+'.jpg',{type:'image/jpeg',lastModified:Date.now()})}async function uploadEmployeeOfficeAvatar(file){if(!profile)throw Error('سجّل الدخول أولاً.');if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('اختار صورة JPG أو PNG أو WEBP.');const optimized=await prepareAvatarFile(file),key=profile.id+'/'+Date.now()+'.jpg';const up=await sb.storage.from('employee-avatars').upload(key,optimized,{contentType:optimized.type,upsert:false});if(up.error)throw up.error;const url=sb.storage.from('employee-avatars').getPublicUrl(key).data.publicUrl;const saved=await sb.rpc('set_employee_avatar',{p_employee_id:profile.id,p_avatar_url:url});if(saved.error)throw saved.error;profile.avatar_url=url;$('employeeOfficePhoto').src=url;$('topAvatar').innerHTML='<img src="'+esc(url)+'" alt="صورة '+esc(profile.name)+'">';$('topEmployeeName').textContent=profile.name||'';$('avatar').innerHTML='<img src="'+esc(url)+'" alt="صورة '+esc(profile.name)+'">';$('employeeOfficeAvatar').innerHTML='<img src="'+esc(url)+'" alt="صورة '+esc(profile.name)+'">';$('employeeOfficeAvatarLabel').textContent='تغيير صورتي الشخصية';$('employeeOfficeAvatarHint').textContent='تم حفظ الصورة بنجاح، وتقدر تغيّرها في أي وقت.';toast('تم تحديث صورتك الشخصية')}
async function showSystemNotification(n){if(!n||!n.id||!('Notification'in window)||Notification.permission!=='granted'||!('serviceWorker'in navigator))return;const key='khalifa-system-notification-'+profile?.id+'-'+n.id;try{if(localStorage.getItem(key)==='1')return;localStorage.setItem(key,'1')}catch{}try{const reg=await navigator.serviceWorker.ready;const logo=new URL('khalifa-logo.jpg',reg.scope).href;const avatar=n.avatar_url||logo;const target=n.target_url||(manager()?'/khalifa-hr-system/#notification-'+encodeURIComponent(n.id):'/khalifa-hr-system/employee.html#notification-'+encodeURIComponent(n.id));await reg.showNotification(n.title||'إشعار من شركة الخليفة',{body:n.body||'لديك تحديث جديد من الإدارة',icon:avatar,badge:logo,image:avatar,timestamp:Date.parse(n.created_at)||Date.now(),tag:'khalifa-'+n.id,renotify:false,requireInteraction:false,visibility:'public',data:{createdAt:n.created_at,url:target}})}catch(err){try{localStorage.removeItem(key)}catch{}console.warn('System notification failed',err)}}function connectEmployeeNotifications(){if(!sb||!profile||manager()||employeeNotificationsChannel)return;employeeNotificationsChannel=sb.channel('khalifa-notifications-'+profile.id).on('postgres_changes',{event:'INSERT',schema:'public',table:'notifications',filter:'employee_id=eq.'+profile.id},payload=>{const n=payload.new||{};if(!n.id)return;toast('وصلك إشعار جديد من الإدارة');void showSystemNotification(n);void employeeOffice();void loadNotifications()}).subscribe(status=>{if(status==='CHANNEL_ERROR'||status==='TIMED_OUT')console.warn('Employee notifications realtime:',status)})}
function urlBase64ToUint8Array(value){const padding='='.repeat((4-value.length%4)%4);const raw=atob((value+padding).replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from([...raw].map(c=>c.charCodeAt(0)))}
async function ensureWebPushConfig(){if(!manager()||!sb)return;try{const {data,error}=await sb.functions.invoke('send-web-push',{body:{action:'initialize'}});if(error)throw error;if(data?.publicKey)khalifaPushPublicKey=data.publicKey}catch(e){console.warn('Web Push initialization:',e)}}
function setEmployeePushUi(state,message){const button=$('employeeOfficeEnableNotifications'),hint=$('employeeOfficeNotificationPermission');if(!button)return;button.classList.toggle('push-attention',state==='needs-permission'||state==='denied'||state==='retry');button.disabled=state==='unsupported'||state==='active';button.textContent=({unsupported:'الإشعارات غير مدعومة',active:'الإشعارات مفعّلة ✓',denied:'إعادة المحاولة بعد السماح',retry:'إعادة ربط الإشعارات','needs-permission':'فعّل إشعارات الصلاة الآن'}[state]||'تفعيل إشعارات الصلاة');if(hint&&message)hint.textContent=message}
async function savePushDeviceSubscription(employeeId,isManager=false){let publicKey=khalifaPushPublicKey;if(isManager){await ensureWebPushConfig();publicKey=khalifaPushPublicKey}else{const result=await sb.functions.invoke('send-web-push',{body:{action:'get_public_key'}});if(result.error)throw result.error;publicKey=result.data?.publicKey}if(!publicKey)throw Error('مفتاح الإشعارات غير متاح حالياً. حاول مرة أخرى بعد قليل.');const reg=await navigator.serviceWorker.ready;let subscription=await reg.pushManager.getSubscription();if(!subscription)subscription=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:urlBase64ToUint8Array(publicKey)});const json=subscription.toJSON();const saved=await sb.from('push_subscriptions').upsert({employee_id:employeeId,endpoint:json.endpoint,p256dh:json.keys?.p256dh,auth:json.keys?.auth,expiration_time:json.expirationTime?new Date(json.expirationTime).toISOString():null,user_agent:navigator.userAgent},{onConflict:'endpoint'});if(saved.error)throw saved.error;return reg}
async function restorePushDeviceSubscription(employeeId,isManager){const button=$(isManager?'enableManagerNotifications':'employeeOfficeEnableNotifications');if(!employeeId)return false;if(!('Notification'in window)||!('serviceWorker'in navigator)||!('PushManager'in window)){if(!isManager)setEmployeePushUi('unsupported','هذا المتصفح لا يدعم إشعارات الخلفية. افتح البرنامج من متصفح حديث يدعم الإشعارات.');return false}if(Notification.permission!=='granted'){if(!isManager){const denied=Notification.permission==='denied';setEmployeePushUi(denied?'denied':'needs-permission',denied?'إشعارات الموقع محظورة من إعدادات المتصفح. افتح إعدادات الموقع وغيّر الإشعارات إلى سماح، ثم ارجع واضغط «إعادة المحاولة بعد السماح».':'اضغط «فعّل إشعارات الصلاة الآن» ووافق على رسالة المتصفح حتى تصلك مواقيت الصلاة حتى لو البرنامج مقفول.')}else if(button&&Notification.permission==='denied'){button.textContent='الإشعارات مرفوضة من إعدادات الجهاز';button.disabled=false}return false}try{const reg=await savePushDeviceSubscription(employeeId,isManager);if(isManager){if(button){button.textContent='الإشعارات مفعّلة';button.disabled=true}}else setEmployeePushUi('active','إشعارات الصلاة مفعّلة ومحفوظة على هذا الجهاز.');return true}catch(e){console.warn('Push subscription restore:',e);if(!isManager)setEmployeePushUi('retry','تعذر ربط جهازك حاليًا: '+(e?.message||'خطأ غير معروف')+' اضغط لإعادة المحاولة.');else if(button){button.textContent='إعادة ربط الإشعارات';button.disabled=false}return false}}
async function enableEmployeeOfficeNotifications(){if(!('Notification'in window)){setEmployeePushUi('unsupported','المتصفح لا يدعم إشعارات المواقع.');return}try{let permission=Notification.permission;if(permission!=='granted')permission=await Notification.requestPermission();if(permission!=='granted'){const denied=permission==='denied';setEmployeePushUi(denied?'denied':'needs-permission',denied?'افتح إعدادات الموقع في المتصفح واسمح بالإشعارات، ثم ارجع واضغط إعادة المحاولة.':'لم يتم منح الإذن بعد. اضغط الزر ووافق على رسالة المتصفح.');return}if(!('serviceWorker'in navigator)||!('PushManager'in window))throw Error('المتصفح لا يدعم إشعارات الخلفية.');const reg=await savePushDeviceSubscription(profile.id,false);await reg.showNotification('تم تفعيل إشعارات شركة الخليفة',{body:'ستصلك تنبيهات الصلاة الخمسة حتى عند إغلاق صفحة البرنامج.',icon:'./khalifa-logo.jpg',tag:'khalifa-notifications-enabled'});setEmployeePushUi('active','تم تفعيل إشعارات الصلاة بالخلفية. ستصلك المواعيد حتى عند إغلاق الصفحة.')}catch(e){setEmployeePushUi('retry',e.message||'تعذر تفعيل الإشعارات. اضغط لإعادة المحاولة.');fail(e)}}
async function enableManagerNotifications(){const button=$('enableManagerNotifications');if(!('Notification'in window)){toast('المتصفح لا يدعم إشعارات المواقع.');return}try{const permission=await Notification.requestPermission();if(permission!=='granted'){toast('اسمح بإشعارات الموقع من إعدادات المتصفح.');return}if(!('serviceWorker'in navigator)||!('PushManager'in window))throw Error('المتصفح لا يدعم إشعارات الخلفية.');const {data,error}=await sb.functions.invoke('send-web-push',{body:{action:'get_public_key'}});if(error)throw error;if(!data?.publicKey)throw Error(data?.error||'خدمة الإشعارات الخلفية لم تجهز بعد.');const reg=await navigator.serviceWorker.ready;let subscription=await reg.pushManager.getSubscription();if(!subscription)subscription=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:urlBase64ToUint8Array(data.publicKey)});const json=subscription.toJSON();const saved=await sb.from('push_subscriptions').upsert({employee_id:profile.id,endpoint:json.endpoint,p256dh:json.keys?.p256dh,auth:json.keys?.auth,expiration_time:json.expirationTime?new Date(json.expirationTime).toISOString():null,user_agent:navigator.userAgent},{onConflict:'endpoint'});if(saved.error)throw saved.error;await reg.showNotification('إشعارات شركة الخليفة مفعّلة',{body:'ستصلك تنبيهات الطلبات والتحديثات على هذا الجهاز.',icon:'./khalifa-logo.jpg',tag:'khalifa-manager-enabled',visibility:'public'});button.textContent='الإشعارات مفعّلة';button.disabled=true;toast('تم تفعيل إشعارات جهاز حسين')}catch(e){console.error(e);toast(e.message||'تعذر تفعيل الإشعارات')}}const DEFAULT_AVATAR='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#d9f3f0"/><stop offset="1" stop-color="#b8cbd4"/></linearGradient><linearGradient id="j" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#ffffff" stop-opacity=".98"/><stop offset=".48" stop-color="#c8e8e5" stop-opacity=".9"/><stop offset="1" stop-color="#7ea9b0" stop-opacity=".96"/></linearGradient></defs><rect x="2" y="2" width="116" height="116" rx="18" fill="#f8fafb"/><ellipse cx="60" cy="105" rx="31" ry="6" fill="#5b7c85" opacity=".2"/><circle cx="60" cy="39" r="21" fill="url(#j)" stroke="#ffffff" stroke-width="3"/><path d="M23 100c2-23 16-38 37-38s35 15 37 38c-17 12-57 12-74 0Z" fill="url(#j)" stroke="#ffffff" stroke-width="3"/><path d="M47 32c5-8 17-10 25-3" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".8"/><circle cx="53" cy="42" r="2" fill="#526e78"/><circle cx="67" cy="42" r="2" fill="#526e78"/></svg>');let selectedEmployeeId=null,selectedWeekStart=null;
function weekStart(d){const x=new Date(d+'T12:00:00');x.setDate(x.getDate()-((x.getDay()+1)%7));return x}
function iso(d){return new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo'}).format(d)}
function shiftDate(d,n){const x=new Date(d);x.setDate(x.getDate()+n);return x}
let employeeLinkRefreshBusy=false;async function refreshEmployeeLinkStatuses(){if(!manager()||employeeLinkRefreshBusy||!$('employees')||$('employees').classList.contains('hidden'))return;employeeLinkRefreshBusy=true;try{const registry=await rows(sb.from('employee_account_registry').select('employee_id,link_status'));const linked=new Set(registry.filter(r=>r.link_status==='linked').map(r=>r.employee_id));document.querySelectorAll('#employeeCardsGrid [data-employee]').forEach(card=>{const isLinked=linked.has(card.dataset.employee),state=card.querySelector('.employee-link-state');card.classList.toggle('is-linked',isLinked);card.classList.toggle('is-unlinked',!isLinked);if(state){state.classList.toggle('is-linked',isLinked);state.classList.toggle('is-unlinked',!isLinked);state.innerHTML='<i aria-hidden="true"></i>'+(isLinked?'مرتبط':'غير مرتبط')}})}catch(e){console.warn('Employee Gmail link status refresh:',e)}finally{employeeLinkRefreshBusy=false}}
async function employees(){if(!manager())return;try{const a=await rows(sb.from('employees').select('id,name,username,job_title,active,role,user_id,avatar_url').eq('role','employee').order('name'));let registry=[];try{registry=await rows(sb.from('employee_account_registry').select('employee_id,link_status').in('employee_id',a.map(x=>x.id)))}catch(linkError){console.warn('Gmail link status unavailable; keeping staff list visible:',linkError)}const linkedEmployeeIds=new Set(registry.filter(r=>r.link_status==='linked').map(r=>r.employee_id));const q=$('employeeSearch').value.trim().toLowerCase();const visible=a.filter(x=>!q||(x.name+' '+(x.username||'')+' '+(x.job_title||'')).toLowerCase().includes(q));$('employeeCardsGrid').innerHTML=visible.map((x,i)=>{const linked=linkedEmployeeIds.has(x.id);const avatar=x.avatar_url||DEFAULT_AVATAR;return '<button type="button" class="employee-card '+(linked?'is-linked':'is-unlinked')+'" data-employee="'+x.id+'"><span class="employee-card-icon"><img src="'+esc(avatar)+'" alt="صورة '+esc(x.name)+'"></span><span class="employee-card-info"><span class="employee-card-name">'+esc(x.name)+'</span><span class="employee-card-username">'+(x.username?'@'+esc(x.username):'بدون اسم مستخدم')+'</span><span class="employee-link-state '+(linked?'is-linked':'is-unlinked')+'"><i aria-hidden="true"></i>'+(linked?'مرتبط':'غير مرتبط')+'</span></span></button>'}).join('')+'<button type="button" class="employee-card add-employee-card" id="addEmployeeCard"><span class="add-employee-plus" aria-hidden="true">＋</span><span class="add-employee-label">إضافة موظف جديد</span><span class="add-employee-user" aria-hidden="true">♙＋</span></button>';$('addEmployeeCard').onclick=()=>{$('employeeCreatePanel').hidden=false;$('employeeCreatePanel').classList.remove('hidden');$('employeeCreatePanel').scrollIntoView({behavior:'smooth',block:'start'});$('employeeForm').querySelector('[name="name"]').focus()};$('employeesTable').innerHTML='';}catch(e){fail(e)}}async function openEmployeeDetail(id,weekDate){if(!manager())return;try{selectedEmployeeId=id;const person=await rows(sb.from('employees').select('*').eq('id',id).limit(1));if(!person.length)throw Error('ملف الموظف غير موجود');const p=person[0];$('employeeDetailName').textContent=p.name;$('employeeDetailAvatar').src=p.avatar_url||DEFAULT_AVATAR;$('employeeDetailMeta').textContent=(p.job_title||'موظف')+' · '+(p.username||'بدون اسم مستخدم');$('employeeAccountUsername').textContent=p.username||'لم يتم إنشاء اسم مستخدم';const base=weekDate?new Date(weekDate):new Date();selectedWeekStart=weekStart(iso(base));const from=iso(selectedWeekStart),to=iso(shiftDate(selectedWeekStart,6));const [att,monthly,loanRows,permissionRows]=await Promise.all([rows(sb.from('attendance').select('work_date,check_in,check_out,is_late,late_minutes,attendance_status,notes').eq('employee_id',id).gte('work_date',from).lte('work_date',to).order('work_date')),rows(sb.from('employee_monthly_summaries').select('month_start,attendance_days,late_days,late_minutes,worked_minutes').eq('employee_id',id).order('month_start',{ascending:false}).limit(12)),rows(sb.from('loans').select('amount,reason,status,created_at,transaction_type').eq('employee_id',id).order('created_at',{ascending:false}).limit(100)),rows(sb.from('permissions').select('permission_date,from_time,to_time,reason,status').eq('employee_id',id).order('created_at',{ascending:false}).limit(100))]);$('employeeWeekTable').innerHTML=Array.from({length:7},(_,i)=>{const d=shiftDate(selectedWeekStart,i),key=iso(d),r=att.find(x=>x.work_date===key);return '<tr><td>'+['السبت','الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة'][i]+'</td><td>'+date(key)+'</td><td>'+(r?time(r.check_in):'—')+'</td><td>'+(r?time(r.check_out):'—')+'</td><td><span class="status '+(r?.attendance_status==='absent'?'rejected':r?.check_out?'approved':r?.check_in?'pending':'rejected')+'">'+(r?.attendance_status==='absent'?'غياب':r?.check_out?'حضور وانصراف مكتمل':r?.check_in?(r.is_late?'متأخر '+Number(r.late_minutes||0)+' دقيقة':'حضور فقط'):'بدون تسجيل')+'</span></td><td>'+esc(r?.notes||'—')+'</td></tr>'}).join('');$('employeeMonthlyTable').innerHTML=monthly.map(m=>'<tr><td>'+date(m.month_start)+'</td><td>'+Number(m.attendance_days||0)+'</td><td>'+Number(m.late_days||0)+'</td><td>'+Number(m.late_minutes||0)+'</td><td>'+(Number(m.worked_minutes||0)/60).toLocaleString('ar-EG',{maximumFractionDigits:1})+'</td></tr>').join('')||'<tr><td colspan="5">سيظهر الملخص بعد نهاية الشهر وتشغيل التجميع الشهري.</td></tr>';$('employeeDetailSummary').innerHTML='';$('employeeLoansTable').innerHTML=loanRows.map(x=>'<tr><td>'+(x.transaction_type==='deduction'?'خصم':'سلفة')+'</td><td>'+money(x.amount)+'</td><td>'+esc(x.reason||'—')+'</td><td>'+date(x.created_at?.slice(0,10))+'</td><td><span class="status '+x.status+'">'+(statusLabel[x.status]||x.status)+'</span></td></tr>').join('')||'<tr><td colspan="5">لا توجد حركات مالية مسجلة.</td></tr>';$('employeePermissionsTable').innerHTML=permissionRows.map(x=>'<tr><td>'+date(x.permission_date)+'</td><td>'+esc(x.from_time)+'</td><td>'+esc(x.to_time)+'</td><td>'+esc(x.reason||'—')+'</td><td><span class="status '+x.status+'">'+(statusLabel[x.status]||x.status)+'</span></td></tr>').join('')||'<tr><td colspan="5">لا توجد طلبات أذونات.</td></tr>';$('employeeDetailPanel').classList.remove('hidden');$('employeeDetailPanel').scrollIntoView({behavior:'smooth',block:'start'})}catch(e){fail(e)}}

function updateAttendanceCountdown(startTime){
 const out=$('attendanceCountdown'),label=$('attendanceCountdownTarget');if(!out)return;
 const [hh,mm]=(String(startTime||'10:00').slice(0,5)).split(':').map(Number);
 const cairoWeekday=d=>new Intl.DateTimeFormat('en-US',{weekday:'long',timeZone:'Africa/Cairo'}).format(d);
 const tick=()=>{
  const now=new Date(),todayName=cairoWeekday(now),target=new Date(now);target.setHours(hh||0,mm||0,0,0);
  // Thursday from 00:00 and all Friday count down to Saturday's configured start time.
  if(todayName==='Thursday')target.setDate(target.getDate()+2);
  else if(todayName==='Friday')target.setDate(target.getDate()+1);
  else{
   if(target<=now)target.setDate(target.getDate()+1);
   if(cairoWeekday(target)==='Friday')target.setDate(target.getDate()+1);
  }
  const ms=Math.max(0,target-now),total=Math.floor(ms/1000),days=Math.floor(total/86400),hours=Math.floor((total%86400)/3600),minutes=Math.floor((total%3600)/60),seconds=total%60;
  out.textContent=(days?days+' يوم ':'')+[hours,minutes,seconds].map(v=>String(v).padStart(2,'0')).join(':');
  if(label)label.textContent='موعد الحضور القادم · '+target.toLocaleString('ar-EG',{weekday:'long',hour:'2-digit',minute:'2-digit',timeZone:'Africa/Cairo'});
 };
 tick();if(attendanceCountdownTimer)clearInterval(attendanceCountdownTimer);attendanceCountdownTimer=setInterval(tick,1000);
}
let attendanceCountdownTimer=null;
setInterval(()=>{if(!profile||manager())return;const b=$('employeeOfficeCheckoutAction');if(!b)return;const mins=cairoMinutes(),friday=cairoFriday(),recorded=!b.dataset.id;b.disabled=friday||mins<900||recorded;b.textContent=recorded?'تم تسجيل الانصراف':mins<900?'يفتح الساعة 3:00 مساءً':'تسجيل الانصراف';},15000);
function attendanceWeekStart(value){
 const d=new Date(String(value||today())+'T12:00:00');const offset=(d.getDay()+1)%7;d.setDate(d.getDate()-offset);return new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo'}).format(d);
}
function renderEmployeeAttendanceWeeks(records){
 const host=$('attendanceTable');if(!host)return;
 const byDate=new Map((records||[]).map(x=>[x.work_date,x]));
 const currentStart=attendanceWeekStart(today());
 const starts=[...new Set([currentStart,...(records||[]).map(x=>attendanceWeekStart(x.work_date))])].filter(x=>x>='2026-12-26').sort((a,b)=>b.localeCompare(a));
 const buildRows=start=>{
  const first=new Date(start+'T12:00:00');
  return Array.from({length:7},(_,i)=>{
   const d=new Date(first);d.setDate(first.getDate()+i);
   const key=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo'}).format(d);
   const r=byDate.get(key),weekday=['السبت','الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس','الجمعة'][i];
   const status=i===6?'إجازة أسبوعية':!r?'—':r.attendance_status==='absent'?'غياب':r.check_out?'مكتمل':r.is_late?'متأخر':'حاضر';
   return '<tr><td>'+weekday+'</td><td>'+date(key)+'</td><td>'+time(r?.check_in)+'</td><td>'+time(r?.check_out)+'</td><td>'+status+'</td><td>'+esc(r?.notes||'—')+'</td></tr>';
  }).join('');
 };
 const currentRows=buildRows(currentStart);
 const archive=starts.filter(x=>x!==currentStart).map(start=>{
  const end=new Date(start+'T12:00:00');end.setDate(end.getDate()+6);
  const label=date(start)+' – '+date(new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo'}).format(end));
  return '<details class="attendance-archive-week"><summary>أسبوع '+label+'</summary><div class="table-wrap"><table><thead><tr><th>اليوم</th><th>التاريخ</th><th>وقت الحضور</th><th>وقت الانصراف</th><th>الحالة</th><th>ملاحظات</th></tr></thead><tbody>'+buildRows(start)+'</tbody></table></div></details>';
 }).join('');
 host.innerHTML=currentRows;
 let panel=$('attendanceArchivePanel');
 if(!panel){panel=document.createElement('div');panel.id='attendanceArchivePanel';panel.className='attendance-archive-panel';host.closest('.panel')?.appendChild(panel)}
 panel.innerHTML='<button type="button" class="btn pale" id="attendanceArchiveToggle">الأرشيف الأسبوعي ('+archive.length+')</button><div id="attendanceArchiveList" class="hidden">'+(archive||'<p class="muted">لا توجد أسابيع سابقة محفوظة بعد.</p>')+'</div>';
 $('attendanceArchiveToggle')?.addEventListener('click',()=>{$('attendanceArchiveList')?.classList.toggle('hidden')});
}
async function attendance(){if(manager())return;try{
 const [a,settings]=await Promise.all([
  rows(sb.from('attendance').select('*').eq('employee_id',profile.id).order('work_date',{ascending:false}).limit(1000)),
  rows(sb.from('work_settings').select('start_time').eq('id',true).limit(1))
 ]);
 renderEmployeeAttendanceWeeks(a);
 const r=a.find(x=>x.work_date===today()),mins=cairoMinutes(),insideWindow=mins>=600&&mins<900;
 const attendanceState=$('attendanceState'),attendanceHint=$('attendanceHint');
 if(attendanceState)attendanceState.textContent=!r?'لم يتم تسجيل الحضور':r.attendance_status==='absent'?'غياب':r.check_out?'اكتمل تسجيل اليوم':r.is_late?'حضور متأخر':'حضور في الموعد';
 if(attendanceHint)attendanceHint.textContent=!r?(!insideWindow?(mins<600?'تسجيل الحضور متاح من الساعة 10:00 صباحًا إلى 3:00 مساءً.':'انتهى وقت تسجيل الحضور اليوم.'):'فعّل الموقع وسجّل من داخل مقر الشركة بين 10:00 صباحًا و3:00 مساءً.'):r.attendance_status==='absent'?(r.notes||'غياب'):r.check_out?'تم تسجيل الحضور والانصراف لهذا اليوم.':r.is_late?'يوم تأخير · وقت الحضور: '+time(r.check_in):'تم تسجيل الحضور في الموعد: '+time(r.check_in);
 updateAttendanceCountdown(settings[0]?.start_time||'10:00');
 }catch(e){fail(e)}}
 
const statusLabel={pending:'قيد المراجعة',approved:'تم القبول',rejected:'تم الرفض'};
async function loans(){try{const a=await rows(sb.from('loans').select('*').eq('employee_id',profile.id).in('transaction_type',['loan','deduction']).order('created_at',{ascending:false}));const label=x=>x.transaction_type==='deduction'?'خصم':'سلفة';const action=x=>({pending:'قيد المراجعة',approved:'تم القبول',rejected:'تم الرفض'}[x.status]||x.status);const net=a.filter(x=>x.status==='approved').reduce((sum,x)=>sum+(x.transaction_type==='deduction'?-1:1)*Number(x.amount||0),0);$('loansTable').innerHTML=a.map(x=>'<tr><td>'+label(x)+'</td><td>'+money(x.amount)+'</td><td>'+esc(x.reason||'—')+'</td><td>'+date(x.created_at?.slice(0,10))+'</td><td><span class="status '+x.status+'">'+action(x)+'</span></td></tr>').join('')||'<tr><td colspan="5">لا توجد حركات مالية حتى الآن.</td></tr>';const old=$('loanBalance');if(old)old.textContent=money(net)}catch(e){fail(e)}}
async function cashWithdrawals(){try{const a=await rows(sb.from('loans').select('amount,reason,status,created_at,paid_at').eq('employee_id',profile.id).eq('transaction_type','cash_withdrawal').order('created_at',{ascending:false}));$('cashWithdrawalsTable').innerHTML=a.map(x=>'<tr><td>سحب فودافون كاش</td><td>'+money(x.amount)+'</td><td>'+esc(x.reason||'—')+'</td><td>'+date(x.created_at?.slice(0,10))+'</td><td><span class="status '+(x.paid_at?'approved':x.status)+'">'+(x.paid_at?'تم الصرف':({pending:'قيد المراجعة',approved:'تم القبول',rejected:'تم الرفض'}[x.status]||x.status))+'</span></td></tr>').join('')||'<tr><td colspan="5">لا توجد طلبات سحب حتى الآن.</td></tr>'}catch(e){fail(e)}}
async function permissions(){try{const q=sb.from('permissions').select('*,employee:employees!permissions_employee_id_fkey(name)').order('created_at',{ascending:false});const a=await rows(q);const list=manager()?a:a.filter(x=>x.employee_id===profile.id);$('permissionsTable').innerHTML=list.map(x=>'<tr><td>'+esc(x.employee?.name||profile.name)+'</td><td>'+(x.from_day&&x.to_day?'من '+esc(x.from_day)+' إلى '+esc(x.to_day):date(x.permission_date))+'</td><td>'+(x.from_day&&x.to_day?'—':esc(x.from_time||'')+' – '+esc(x.to_time||''))+'</td><td>'+esc(x.reason)+'</td><td><span class="status '+x.status+'">'+(statusLabel[x.status]||x.status)+'</span></td><td>'+(manager()&&x.status==='pending'?'<button class="action approve-action" data-review="permission" data-id="'+x.id+'" data-status="approved">موافقة</button><button class="action reject-action" data-review="permission" data-id="'+x.id+'" data-status="rejected">رفض</button>':'—')+'</td></tr>').join('')||'<tr><td colspan="6">لا توجد طلبات إجازة.</td></tr>'}catch(e){fail(e)}}
async function reports(){if(!manager())return;try{const a=await rows(sb.from('attendance').select('*,employee:employees(name)').order('work_date'));const n=new Date(),start=new Date(n);start.setDate(n.getDate()-((n.getDay()+1)%7));const from=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo'}).format(start),week=a.filter(x=>x.work_date>=from);$('reportContent').innerHTML='<div class="line"><span>بداية الأسبوع · السبت</span><b>'+date(from)+'</b></div><div class="line"><span>إجمالي سجلات الحضور</span><b>'+week.length+'</b></div>'+week.map(x=>'<div class="line"><span>'+esc(x.employee?.name||'—')+' · '+date(x.work_date)+'</span><b>'+time(x.check_in)+' / '+time(x.check_out)+'</b></div>').join('')}catch(e){fail(e)}}
async function createPresetEmployees(){if(!manager())return;const list=[['أحمد تايجر','ahmed.tiger'],['أحمد جميل','ahmed.gamil'],['أحمد تيفا','ahmed.tefa'],['خالد','khaled'],['أبو أنس','abo.anas'],['مصطفى طه','mostafa.taha'],['عبد الرحيم','abdelrahim'],['سيد','sayed'],['كاظم','kazem']];const btn=$('createPresetEmployees');btn.disabled=true;btn.textContent='جارٍ إنشاء الحسابات...';const results=[];try{for(const [name,username] of list){const existing=await rows(sb.from('employees').select('id,name,user_id,active').eq('username',username).limit(1));if(existing[0]?.user_id){results.push({name,username,status:'موجود بالفعل',password:null});continue}if(existing[0]){results.push({name,username,status:'يوجد ملف بدون حساب مرتبط؛ راجعه يدويًا',password:null});continue}const password=temporaryPassword();const {data,error}=await sb.functions.invoke('create-employee',{body:{name,username,password,job_title:'موظف',salary:0,role:'employee'}});if(error||!data?.success){results.push({name,username,status:data?.error||error?.message||'تعذر الإنشاء',password:null});continue}results.push({name,username,status:'تم إنشاء الحساب',password});try{const created=await rows(sb.from('employees').select('id').eq('username',username).limit(1));if(created[0])await sb.from('notifications').insert({employee_id:created[0].id,title:'أهلاً بك في شركة الخليفة',body:'تم إنشاء حسابك الشخصي. استخدم اسم المستخدم وكلمة المرور المرسلين لك للدخول إلى بوابة الموظفين.',kind:'welcome'})}catch(x){console.warn('welcome notice',x)}}const successful=results.filter(x=>x.password);const textRows=results.map(x=>'<tr><td>'+esc(x.name)+'</td><td>'+esc(x.username)+'</td><td>'+(x.password?'<b>'+esc(x.password)+'</b>':esc(x.status))+'</td></tr>').join('');$('presetCredentials').classList.remove('hidden');$('presetCredentials').innerHTML='<h3>نتيجة تجهيز حسابات الموظفين</h3><div class="table-wrap"><table><thead><tr><th>الموظف</th><th>اسم المستخدم</th><th>كلمة المرور الرقمية / الحالة</th></tr></thead><tbody>'+textRows+'</tbody></table></div>'+(successful.length?'<button class="action" id="copyPresetCredentials">نسخ بيانات الدخول للحسابات الجديدة</button><p class="notice">احفظ كلمات المرور الآن وشارك كل موظف بياناته بشكل خاص. لن يعرض النظام كلمة المرور القديمة مرة أخرى.</p>':'');if(successful.length){const copy=successful.map(x=>'الاسم: '+x.name+'\nاسم المستخدم: '+x.username+'\nكلمة المرور الدائمة: '+x.password).join('\n\n')+'\n\nرابط الموظف: '+new URL('./',location.href).href;$('copyPresetCredentials').onclick=()=>navigator.clipboard.writeText(copy).then(()=>toast('تم نسخ بيانات الدخول'));}await employees();toast('انتهى تجهيز الحسابات. راجع نتيجة كل اسم بالأسفل.')}catch(e){fail(e)}finally{btn.disabled=false;btn.textContent='إنشاء حسابات الموظفين التسعة'}}
async function createEmployee(e){e.preventDefault();const d=values(e.target);try{const {data,error}=await sb.functions.invoke('create-employee',{body:{name:d.name,username:d.username.trim().toLowerCase(),password:d.password,phone:d.phone,job_title:d.job_title,salary:0,hire_date:d.hire_date||null,role:'employee'}});if(error)throw error;if(!data?.success)throw Error(data?.error||'تعذر إنشاء الحساب');const employeeLoginUrl=new URL('./',location.href).href;const credentials='اسم المستخدم: '+data.username+'\\nكلمة المرور الدائمة: '+d.password+'\\nرابط تسجيل الدخول: '+employeeLoginUrl;$('createdCredentials').classList.remove('hidden');$('createdCredentials').innerHTML='<b>تم إنشاء الحساب بنجاح</b><p>اسم المستخدم: <strong>'+esc(data.username)+'</strong></p><p>كلمة المرور الدائمة: <strong>'+esc(d.password)+'</strong></p><p>رابط صفحة الموظفين: <a href="'+esc(employeeLoginUrl)+'" target="_blank" rel="noopener">فتح صفحة تسجيل الدخول</a></p><button class="action" id="copyCredentials">نسخ بيانات الدخول والرابط</button><small>ابعت بيانات الدخول للموظف بشكل خاص. كلمة المرور لا تنتهي تلقائيًا ولا تتغير عند تسجيل الخروج.</small>';$('copyCredentials').onclick=()=>navigator.clipboard.writeText(credentials).then(()=>toast('تم نسخ بيانات الدخول'));e.target.reset();try{const created=await rows(sb.from('employees').select('id').eq('username',data.username).limit(1));if(created[0])await sb.from('notifications').insert({employee_id:created[0].id,title:'أهلاً بك في شركة الخليفة',body:'تم إنشاء حسابك وربطه بنظام الموارد البشرية. يمكنك تسجيل الدخول من الرابط المرسل إليك ومتابعة حضورك وطلباتك.',kind:'welcome'});}catch(noticeError){console.warn('welcome notification',noticeError)}await employees()}catch(x){fail(x)}}
async function review(type,id,status,notificationId){try{if(type==='loan'||type==='cash_withdrawal'){const {data,error}=await sb.rpc(type==='cash_withdrawal'?'manager_decide_cash_withdrawal':'manager_decide_loan',{p_loan_id:id,p_decision:status||'approved',p_notification_id:notificationId||null});if(error)throw error;if(!data?.success)throw Error('لم يؤكد السيرفر تسجيل القرار.');toast(data.action_label==='تم القبول'?'تم قبول السلفة وتسجيلها في ملف الموظف':'تم رفض السلفة وتسجيل الرفض في ملف الموظف');await Promise.all([loadNotifications(),loans()]);return}const {data,error}=await sb.rpc('manager_decide_permission',{p_permission_id:id,p_decision:status||'approved',p_notification_id:notificationId||null});if(error)throw error;if(!data?.success)throw Error('لم يؤكد السيرفر تسجيل قرار الإجازة.');toast(data.action_label==='تم القبول'?'تم قبول طلب الإجازة':'تم رفض طلب الإجازة');await Promise.all([permissions(),loadNotifications()])}catch(e){fail(e)}}
async function deleteNotification(id){try{const {error}=await sb.from('notifications').delete().eq('id',id).eq('employee_id',profile.id);if(error)throw error;toast('تم حذف الإشعار نهائيًا من صندوقك');if(manager())await loadNotifications();else await Promise.all([employeeOffice(),loadNotifications()])}catch(e){fail(e)}}
async function command(){
 if(!manager())return;
 const input=$('husseinCommand'),raw=input.value.trim();
 if(!raw)return;
 const normalized=raw.replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[٫]/g,'.').replace(/[٬]/g,'');
 try{
  const people=await rows(sb.from('employees').select('id,name').eq('active',true).eq('role','employee'));
  const financial=normalized.match(/(?:سجل|سجّل|اضف|أضف|اعمل)?\s*(سلفة|سلفه|خصم)\s*(?:بمبلغ\s*)?(\d+(?:[.,]\d{1,2})?)\s*(?:ج(?:نيه(?:ًا)?(?:\s*مصري)?|م)?\.?)?\s*(?:(?:للموظف|للموظفة|ل|على|علي|من|عن)\s*)?(.+)/i);
  if(financial){
   const type=/خصم/.test(financial[1])?'deduction':'loan';
   const amount=Number(financial[2].replace(',','.'));
   const name=financial[3].trim().replace(/[.،]+$/,'');
   if(!Number.isFinite(amount)||amount<=0)throw Error('اكتب مبلغ صحيح أكبر من صفر.');
   const matches=people.filter(p=>p.name===name||p.name.includes(name)||name.includes(p.name));
   if(matches.length!==1)throw Error(matches.length?'الاسم مطابق لأكثر من موظف؛ اكتب الاسم كاملًا.':'مش لاقي موظف بالاسم ده.');
   const p=matches[0],label=type==='loan'?'سلفة':'خصم';
   const reason=type==='loan'?'سلفة إدارية مباشرة':'خصم إداري مباشر';
   if(!confirm('تأكيد تسجيل '+label+' بقيمة '+money(amount)+' للموظف '+p.name+'؟'))return;
   const {data,error}=await sb.rpc('manager_record_employee_transaction',{p_employee_id:p.id,p_amount:amount,p_transaction_type:type,p_reason:reason});
   if(error)throw error;
   if(!data)throw Error('لم يؤكد السيرفر حفظ الحركة المالية.');
   toast('تم تسجيل '+label+' بقيمة '+money(amount)+' وإضافتها لسجل '+p.name+' وإرسال إشعار له.');
   input.value='';
   return;
  }
  const msgMatch=normalized.match(/(?:ابعت|أرسل|ارسل)\s+(?:رسالة|تنبيه|رساله)\s+(.+)\s+(?:ل|للموظف|للموظفة)\s+(.+)/i);
  if(msgMatch){
   const body=msgMatch[1].trim(),name=msgMatch[2].trim();
   const matches=people.filter(p=>p.name.includes(name)||name.includes(p.name));
   if(matches.length!==1)throw Error(matches.length?'الاسم مطابق لأكثر من موظف؛ اكتب الاسم كاملًا.':'مش لاقي موظف بالاسم ده.');
   const p=matches[0];
   if(!confirm('إرسال الرسالة إلى '+p.name+'؟\n\n'+body))return;
   const {error}=await sb.from('notifications').insert({employee_id:p.id,title:'رسالة من إدارة شركة الخليفة',body,kind:'info'});
   if(error)throw error;
   toast('تم إرسال الرسالة داخل حساب الموظف.');
   input.value='';
   return;
  }
  throw Error('أمثلة: سلفة 500ج على خالد · خصم 200ج على خالد · سجل سلفة 500 جنيه لأحمد تايجر.');
 }catch(e){fail(e)}
}
function connectManagerNotifications(){if(!sb||!profile||!manager()||managerNotificationsChannel)return;managerNotificationsChannel=sb.channel('khalifa-manager-inbox-'+profile.id).on('postgres_changes',{event:'INSERT',schema:'public',table:'notifications',filter:'employee_id=eq.'+profile.id},payload=>{const n=payload.new||{};if(n.id){toast('وصل إشعار جديد إلى صندوق حسين');if(role!=='hussein')void showSystemNotification(n);void loadNotifications()}}).subscribe(status=>{if(status==='CHANNEL_ERROR'||status==='TIMED_OUT')console.warn('Manager inbox realtime:',status)})}

function employeeAuthMessage(value){const n=$('employeeAuthMessage');if(n)n.textContent=value||''}
async function employeeFunctionError(error){let message=error?.message||'تعذر تنفيذ العملية.',code='';try{const r=error?.context;if(r&&typeof r.clone==='function'){const p=await r.clone().json();message=p.error||p.message||message;code=p.code||''}}catch{}return {message,code}}
function showEmployeeAuthPanel(step,message){
 $('loginScreen').classList.remove('hidden');$('app').classList.add('hidden');$('loginForm').classList.add('hidden');$('employeeAuthPanel').classList.remove('hidden');
 for(const id of ['employeeLinkStep','employeeInitialPasswordPanel','employeeGoogleCodePanel','employeeResetPasswordPanel','employeeRecoveryStep'])$(id)?.classList.add('hidden');
 $(step||'employeeLinkStep')?.classList.remove('hidden');employeeAuthMessage(message||'');
}
async function requireEmployeeAuthSession(){
 const {data,error}=await sb.auth.getSession();if(error)throw error;if(!data.session)throw Error('انتهت جلسة الدخول. سجّل الدخول مرة أخرى.');
 const {data:person,error:personError}=await sb.from('employees').select('id,role,active').eq('user_id',data.session.user.id).eq('active',true).maybeSingle();
 if(personError||!person||person.role!=='employee')throw Error('ربط Gmail متاح لحسابات الموظفين النشطة فقط.');return data.session;
}
async function continueEmployeeGoogleLink(){
 await requireEmployeeAuthSession();
 const {data:identities,error:identityError}=await sb.auth.getUserIdentities();if(identityError)throw identityError;
 if(!(identities?.identities||[]).some(x=>x.provider==='google'))throw Error('لم يتم تأكيد اختيار Gmail. أعد الربط ووافق على حساب Google.');
 const {data,error:finishError}=await sb.functions.invoke('finalize-employee-google-link',{body:{action:'set_email'}});
 if(finishError){const d=await employeeFunctionError(finishError);throw Error(d.message)}
 if(data?.stage==='already_linked'){const {data:userData}=await sb.auth.getUser();await showApp(userData.user);return}
 const {data:userData,error:userError}=await sb.auth.getUser();if(userError)throw userError;
 showEmployeeAuthPanel('employeeGoogleCodePanel','تم إرسال كود التأكيد إلى '+(data?.email_hint||'بريد Gmail المرتبط بحسابك')+'. افتح Gmail واكتب الكود المكوّن من 6 أرقام هنا. الكود صالح لمدة 10 دقائق.');$('employeeGoogleCode')?.focus();
}
async function startEmployeeGoogleLink(){
 await requireEmployeeAuthSession();
 const {data:userData,error:userError}=await sb.auth.getUser();if(userError)throw userError;
 if(userData.user?.app_metadata?.khalifa_google_linked===true){await showApp(userData.user);return}
 const {data:identities,error:identityError}=await sb.auth.getUserIdentities();if(identityError)throw identityError;
 if((identities?.identities||[]).some(x=>x.provider==='google')){await continueEmployeeGoogleLink();return}
 const callback=new URL('employee.html',location.href);callback.search='?google_link=1';callback.hash='';
 employeeAuthMessage('سيتم فتح Google الآن. اختر Gmail الشخصي ووافق على الربط.');
 const {error:linkError}=await sb.auth.linkIdentity({provider:'google',options:{redirectTo:callback.toString(),scopes:'email profile'}});
 if(linkError)throw linkError;
}
async function startEmployeeGoogleRecovery(){
 const {data}=await sb.auth.getSession();
 if(data.session){
  const {data:userData,error:userError}=await sb.auth.getUser();if(userError)throw userError;
  const hasGoogle=(userData.user?.identities||[]).some(x=>x.provider==='google');
  if(!hasGoogle)throw Error('هذا الحساب لم يربط Gmail بعد. سجّل بالبيانات القديمة أولاً.');
  const {data:linkStatus,error:linkStatusError}=await sb.functions.invoke('finalize-employee-google-link',{body:{action:'status'}});if((linkStatusError||!linkStatus?.google_linked)&&userData.user.app_metadata?.khalifa_google_email_verified!==true)throw Error('لم يكتمل ربط Gmail لهذا الحساب.');
  showEmployeeAuthPanel('employeeResetPasswordPanel','تم التحقق من Gmail. أدخل كلمة مرور جديدة من 10 أرقام.');return;
 }
 const callback=new URL('employee.html',location.href);callback.search='?google_recover=1';callback.hash='';
 employeeAuthMessage('سيتم فتح Google للتحقق من هويتك واستعادة الحساب.');
 const {error:oauthError}=await sb.auth.signInWithOAuth({provider:'google',options:{redirectTo:callback.toString(),scopes:'email profile'}});
 if(oauthError)throw oauthError;
}
async function adoptEmployeeFreshSession(data){
 const fresh=data?.session;if(!fresh?.access_token||!fresh?.refresh_token)throw Error('تم حفظ كلمة المرور لكن لم تصل جلسة دخول جديدة. سجّل الدخول مرة أخرى.');
 const {data:sessionData,error}=await sb.auth.setSession({access_token:fresh.access_token,refresh_token:fresh.refresh_token});if(error||!sessionData.session)throw error||new Error('تعذر تثبيت جلسة الدخول الجديدة.');return sessionData.session;
}
async function handleEmployeeGoogleCallback(){
 const params=new URLSearchParams(location.search),hash=new URLSearchParams(location.hash.replace(/^#/,''));const callbackError=params.get('error_description')||params.get('error')||params.get('error_code')||hash.get('error_description')||hash.get('error')||hash.get('error_code');
 if(callbackError){history.replaceState({},'',location.pathname);showEmployeeAuthPanel('employeeLinkStep','تعذر إكمال موافقة Google: '+String(callbackError).replace(/\\+/g,' '));return true}
 if(params.get('google_link')==='1'){
  const {data,error}=await sb.auth.getSession();if(error)throw error;
  if(!data.session){showEmployeeAuthPanel('employeeLinkStep','لم نجد جلسة الموظف بعد الرجوع من Google. سجّل الدخول مرة أخرى ثم أعد الربط.');return true}
  try{await continueEmployeeGoogleLink()}catch(e){showEmployeeAuthPanel('employeeLinkStep',e.message||'لم يكتمل تأكيد Gmail. حاول مرة أخرى.')}
  history.replaceState({},'',location.pathname);return true;
 }
 if(params.get('google_recover')==='1'){
  const {data,error}=await sb.auth.getSession();if(error)throw error;
  if(!data.session){showEmployeeAuthPanel('employeeRecoveryStep','تعذر استعادة جلسة Google. حاول مرة أخرى.');return true}
  try{
   const {data:userData,error:userError}=await sb.auth.getUser();if(userError)throw userError;
   const hasGoogle=(userData.user?.identities||[]).some(x=>x.provider==='google');if(!hasGoogle)throw Error('حساب Google غير مرتبط بهذا الموظف.');
   const {data:person,error:personError}=await sb.from('employees').select('id,role,active').eq('user_id',userData.user.id).eq('active',true).maybeSingle();
   if(personError||!person||person.role!=='employee')throw Error('استعادة الدخول متاحة للموظفين النشطين فقط.');
   const {data:linkStatus,error:linkStatusError}=await sb.functions.invoke('finalize-employee-google-link',{body:{action:'status'}});const eligible=userData.user.app_metadata?.khalifa_google_email_verified===true||(!linkStatusError&&linkStatus?.google_linked===true);
   if(eligible)showEmployeeAuthPanel('employeeResetPasswordPanel','تم التحقق من Gmail. أدخل كلمة مرور جديدة من 10 أرقام.');
   else await continueEmployeeGoogleLink();
  }catch(e){showEmployeeAuthPanel('employeeRecoveryStep',e.message||'تعذر استعادة الحساب.')}
  history.replaceState({},'',location.pathname);return true;
 }
 return false;
}

function speakHappyNewYear(){
 if(!('speechSynthesis'in window)||!('SpeechSynthesisUtterance'in window))return false;
 let spoken=false;
 const speak=()=>{
  if(spoken)return;
  const voices=window.speechSynthesis.getVoices()||[];
  if(!voices.length)return;
  const femaleHints=/female|samantha|ava|jenny|aria|zira|susan|karen|moira|tessa|victoria|serena|google us english/i;
  const voice=voices.find(v=>/^en[-_]US/i.test(v.lang)&&femaleHints.test(v.name))||voices.find(v=>femaleHints.test(v.name))||voices.find(v=>/^en[-_]US/i.test(v.lang))||voices.find(v=>/^en/i.test(v.lang));
  const utterance=new SpeechSynthesisUtterance('Happy New Year');
  utterance.lang='en-US';utterance.rate=.88;utterance.pitch=1.16;utterance.volume=.95;
  if(voice)utterance.voice=voice;
  window.speechSynthesis.cancel();window.speechSynthesis.speak(utterance);spoken=true;
 };
 speak();
 if(!spoken){
  const retry=()=>speak();
  window.speechSynthesis.addEventListener?.('voiceschanged',retry,{once:true});
  setTimeout(retry,650);
 }
 return true;
}
function showEmployeeHolidayWelcome(){
 const overlay=$('khalifaHolidayWelcome');if(!overlay)return;
 let shown=false;try{shown=sessionStorage.getItem('khalifa-2027-welcome-shown')==='1'}catch{}
 if(shown)return;
 try{sessionStorage.setItem('khalifa-2027-welcome-shown','1')}catch{}
 overlay.classList.remove('hidden');
 const sound=$('holidaySoundButton');if(sound)sound.onclick=()=>{speakHappyNewYear();sound.textContent='♪ Happy New Year'};
 speakHappyNewYear();
 const dismiss=()=>{overlay.classList.add('hidden');if('speechSynthesis'in window)window.speechSynthesis.cancel();overlay.removeEventListener('click',dismiss)};
 overlay.addEventListener('click',dismiss,{once:true});
 setTimeout(dismiss,10000);
}
async function showApp(user){try{const p=await rows(sb.from('employees').select('*').eq('user_id',user.id).eq('active',true).limit(1));profile=p[0];if(!profile)throw Error('الحساب غير مربوط بملف موظف نشط. تواصل مع الإدارة.');appUserId=user.id;role=profile.role;let googleLinked=user.app_metadata?.khalifa_google_linked===true,employeeLinkPending=false;if(role==='employee'){try{const {data:linkStatus,error:linkStatusError}=await sb.functions.invoke('finalize-employee-google-link',{body:{action:'status'}});if(!linkStatusError&&linkStatus?.success){googleLinked=linkStatus.google_linked===true;employeeLinkPending=linkStatus.link_pending===true}}catch(linkStatusCheckError){console.warn('Employee Gmail status check:',linkStatusCheckError)}}if(role==='employee'&&!googleLinked){if(employeeLinkPending){const verified=user.app_metadata?.khalifa_google_email_verified===true;showEmployeeAuthPanel(verified?'employeeInitialPasswordPanel':'employeeGoogleCodePanel',verified?'تم تأكيد Gmail. أنشئ كلمة مرورك الجديدة من 10 أرقام لإكمال التسجيل.':'حساب Gmail في انتظار التأكيد. افتح Gmail للحصول على الرمز، ثم ارجع إلى هذه الصفحة واكتبه لإكمال التسجيل.');return}showEmployeeAuthPanel('employeeLinkStep','سجّل الدخول بنجاح. اربط Gmail الخاص بك مرة واحدة لإكمال الدخول إلى مكتبك.');return}if(role==='employee'){try{const loginMark=await sb.rpc('record_employee_portal_login');if(loginMark.error)console.warn('Employee login marker:',loginMark.error)}catch(markError){console.warn('Employee login marker:',markError)}}connectEmployeePresence();if(manager()){void ensureWebPushConfig();connectManagerNotifications();void loadNotifications()}document.querySelectorAll('.company-logo').forEach(img=>{if(window.KHALIFA_LOGO)img.src=window.KHALIFA_LOGO});$('sideName').textContent=profile.name;$('sideRole').textContent=({admin:'مدير النظام',hussein:'مشرف الإدارة',employee:employeeDisplayTitle()}[role]||'موظف');const initial=esc((profile.name||'خ').trim().charAt(0)||'خ');const avatarMarkup=profile.avatar_url?'<img src="'+esc(profile.avatar_url)+'" alt="صورة '+esc(profile.name)+'">':initial;$('avatar').innerHTML=avatarMarkup;$('topAvatar').innerHTML=avatarMarkup;$('avatar').classList.remove('hidden');$('topAvatar').classList.remove('hidden');$('topEmployeeName').textContent=profile.name||'';$('topEmployeeName').classList.toggle('hidden',role!=='employee');document.querySelectorAll('.manager-only').forEach(x=>x.classList.toggle('hidden',!manager()));document.querySelectorAll('.employee-only').forEach(x=>x.classList.toggle('hidden',manager()));$('loginScreen').classList.add('hidden');$('app').classList.remove('hidden');if(role==='employee'){try{history.pushState({khalifaEmployeeHome:true},'',location.href)}catch{}}if(role==='employee')showEmployeeHolidayWelcome();$('today').textContent=new Date().toLocaleDateString('ar-EG',{weekday:'long',year:'numeric',month:'long',day:'numeric',timeZone:'Africa/Cairo'});go(manager()?'dashboard':'employeeOffice');const notificationAnchor=location.hash.slice(1);if(['notificationsList','employeeOfficeNotifications','employeeOfficeAttendanceAction'].includes(notificationAnchor))setTimeout(()=>$(notificationAnchor)?.scrollIntoView({behavior:'smooth',block:'center'}),650);if(role==='employee'&&notificationAnchor==='chat-room')setTimeout(()=>void openEmployeeChat('group'),700);if(role==='employee'&&notificationAnchor==='wa-chat-room')setTimeout(()=>void openEmployeeChat('whatsapp'),700);void restorePushDeviceSubscription(profile.id,manager());if(!manager()){connectEmployeeNotifications();let savedGame=null;try{savedGame=JSON.parse(sessionStorage.getItem('khalifa-active-game')||'null')}catch{}if(profile?.username==='ahmed.tiger'){try{const pilotGame=JSON.parse(localStorage.getItem('khalifa-ahmed-game-pilot')||'null');if(!savedGame&&pilotGame&&Date.now()-Number(pilotGame.at)<15*60*1000)savedGame=pilotGame}catch{}}if(savedGame&&['./games/xo.html','./games/ludo.html'].includes(savedGame.path)){go('gamesRoom');openGameInFrame(savedGame.path,savedGame.title||'لعبة الخليفة')}/* تم إيقاف رسالة صلوا على النبي التي كانت تظهر عند فتح المكتب بعد جلسة اللعبة. */}}catch(e){$('loginError').textContent=e.message;console.error(e)}}
// Restore the pending Gmail verification screen when the employee returns from Gmail or the browser resumes.
async function restoreEmployeeGooglePendingScreen(){
 if(document.visibilityState!=='visible'||!sb||!$('app')?.classList.contains('hidden'))return;
 try{
  const {data:{session},error:sessionError}=await sb.auth.getSession();if(sessionError||!session)return;
  const {data:userData,error:userError}=await sb.auth.getUser();if(userError||!userData.user)return;
  const {data:person,error:personError}=await sb.from('employees').select('id,role,active').eq('user_id',userData.user.id).eq('active',true).maybeSingle();
  if(personError||!person||person.role!=='employee')return;
  const {data:status,error}=await sb.functions.invoke('finalize-employee-google-link',{body:{action:'status'}});
  if(!error&&status?.link_pending){const verified=userData.user.app_metadata?.khalifa_google_email_verified===true;showEmployeeAuthPanel(verified?'employeeInitialPasswordPanel':'employeeGoogleCodePanel',verified?'تم تأكيد Gmail. أكمل بإنشاء كلمة مرورك من 10 أرقام.':'حساب Gmail في انتظار التأكيد. افتح Gmail للحصول على الرمز، ثم ارجع إلى هذه الصفحة واكتبه لإكمال التسجيل.');}
 }catch(e){console.warn('Restore pending Gmail verification:',e)}
}
window.addEventListener('pageshow',()=>{void restoreEmployeeGooglePendingScreen()});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void restoreEmployeeGooglePendingScreen()});

async function init(){if(!window.KHALIFA_SUPABASE_URL||!window.KHALIFA_SUPABASE_ANON_KEY||window.KHALIFA_SUPABASE_URL.includes('YOUR_PROJECT')){$('loginError').textContent='إعدادات الاتصال السحابي غير مكتملة.';return}try{sb=window.supabase.createClient(window.KHALIFA_SUPABASE_URL,window.KHALIFA_SUPABASE_ANON_KEY,{auth:{storageKey:'sb-bhziigtzxgusicauqqkn-auth-token',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'pkce'}});$('loginError').textContent='';$('username').value='';$('password').value='';const callback=new URLSearchParams(location.search);sb.auth.onAuthStateChange((event,session)=>{if(session&&['INITIAL_SESSION','SIGNED_IN','USER_UPDATED'].includes(event)&&!callback.has('google_link')&&!callback.has('google_recover')){if(appUserId!==session.user.id&&!appOpening){appOpening=true;void showApp(session.user).finally(()=>{appOpening=false})}}else if(!session){let activeGame=false;try{const active=JSON.parse(sessionStorage.getItem('khalifa-active-game')||'null');activeGame=profile?.role==='employee'&&!!active&&['./games/xo.html','./games/ludo.html'].includes(active.path)&&Date.now()-Number(active.at||0)<6*60*60*1000}catch{}if(activeGame){console.warn('[Khalifa] ignoring transient SIGNED_OUT while employee game is open');return}appUserId='';appOpening=false;if(presenceChannel){sb.removeChannel(presenceChannel);presenceChannel=null;onlineEmployees.clear()}if(employeeNotificationsChannel){sb.removeChannel(employeeNotificationsChannel);employeeNotificationsChannel=null}if(managerNotificationsChannel){sb.removeChannel(managerNotificationsChannel);managerNotificationsChannel=null}$('app').classList.add('hidden');$('loginScreen').classList.remove('hidden')}});if(await handleEmployeeGoogleCallback())return;const {data:{session}}=await sb.auth.getSession();if(session&&!appUserId&&!appOpening){const {data:userData,error}=await sb.auth.getUser();if(error)throw error;appOpening=true;try{await showApp(userData.user)}finally{appOpening=false}}}catch(e){console.error('Supabase connection check failed',e);$('loginError').textContent='السيرفر غير متصل حاليًا: '+(e.message||'تعذر الوصول إلى قاعدة البيانات')}}
$('loginForm').addEventListener('submit',async e=>{e.preventDefault();if(!sb){$('loginError').textContent='لم يكتمل إعداد الاتصال السحابي.';return}const button=$('loginForm').querySelector('button[type="submit"]');const username=$('username').value.trim().toLowerCase();const password=$('password').value;$('loginError').textContent='';button.disabled=true;button.textContent='جارٍ تسجيل الدخول...';try{const {data:employeeData,error:employeeError}=await sb.functions.invoke('employee-login',{body:{username,password}});if(!employeeError&&employeeData?.access_token&&employeeData?.refresh_token){const {error:sessionError}=await sb.auth.setSession({access_token:employeeData.access_token,refresh_token:employeeData.refresh_token});if(sessionError)throw sessionError;return}if(employeeError){const detail=await employeeFunctionError(employeeError);if(detail.code==='GOOGLE_RECOVERY_AVAILABLE'){showEmployeeAuthPanel('employeeRecoveryStep',detail.message);return}}if(username.includes('@')){const {error}=await sb.auth.signInWithPassword({email:username,password});if(error)throw error}else{const {data,error}=await sb.functions.invoke('login-by-username',{body:{username,password}});if(error||!data?.access_token||!data?.refresh_token)throw error||new Error('تعذر تسجيل الدخول');const {error:sessionError}=await sb.auth.setSession({access_token:data.access_token,refresh_token:data.refresh_token});if(sessionError)throw sessionError}}catch(error){console.error('Login failed:',error);$('loginError').textContent='تعذر تسجيل الدخول. راجع البريد الإلكتروني أو كلمة المرور، أو جرّب اسم المستخدم الخاص بالحساب.'}finally{button.disabled=false;button.innerHTML='دخول إلى حسابي <span>←</span>'}});

$('employeeLinkGoogle').onclick=async()=>{const b=$('employeeLinkGoogle');b.disabled=true;try{await startEmployeeGoogleLink()}catch(e){employeeAuthMessage(e.message||'تعذر بدء ربط Gmail.')}finally{b.disabled=false}};
$('employeeInitialPasswordForm').onsubmit=async e=>{e.preventDefault();const p=$('employeeInitialPassword').value,c=$('employeeInitialPasswordConfirm').value;if(!/^\d{10}$/.test(p)){employeeAuthMessage('كلمة المرور يجب أن تتكون من 10 أرقام بالضبط.');return}if(p!==c){employeeAuthMessage('تأكيد كلمة المرور غير مطابق.');return}const b=e.target.querySelector('button[type="submit"]');b.disabled=true;try{const {data,error}=await sb.functions.invoke('finalize-employee-google-link',{body:{action:'set_password',password:p}});if(error){const d=await employeeFunctionError(error);throw Error(d.message)}await adoptEmployeeFreshSession(data);const {error:completeError}=await sb.functions.invoke('finalize-employee-google-link',{body:{action:'complete'}});if(completeError){const d=await employeeFunctionError(completeError);throw Error(d.message)}await sb.auth.refreshSession();const {data:userData,error:userError}=await sb.auth.getUser();if(userError)throw userError;e.target.reset();history.replaceState({},'',location.pathname);await showApp(userData.user)}catch(x){employeeAuthMessage(x.message||'تعذر حفظ كلمة المرور وفتح المكتب.')}finally{b.disabled=false}};
async function verifyEmployeeGoogleCode(){const input=$('employeeGoogleCode'),button=$('employeeGoogleCodeForm')?.querySelector('button[data-verify-code]');let code=String(input?.value||'').trim().replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g,d=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));if(!/^\d{6}$/.test(code)){employeeAuthMessage('اكتب كود التأكيد المكوّن من 6 أرقام بالأرقام فقط.');input?.focus();return}if(button)button.disabled=true;employeeAuthMessage('جارٍ التحقق من كود Gmail...');try{const {data,error}=await sb.functions.invoke('finalize-employee-google-link',{body:{action:'verify_email_code',code}});if(error){const d=await employeeFunctionError(error);throw Error(d.message)}if(!data?.success||data.stage!=='email_verified')throw Error('لم يؤكد النظام البريد. حاول مرة أخرى.');$('employeeGoogleCodeForm').reset();showEmployeeAuthPanel('employeeInitialPasswordPanel','تم تأكيد Gmail بنجاح. أنشئ كلمة مرورك الجديدة من 10 أرقام لإكمال الدخول.')}catch(x){employeeAuthMessage(x.message||'تعذر تأكيد Gmail.')}finally{if(button)button.disabled=false}}
$('employeeGoogleCodeForm').onsubmit=async e=>{e.preventDefault();await verifyEmployeeGoogleCode()};
$('employeeGoogleCodeForm')?.querySelector('button[data-verify-code]')?.addEventListener('click',e=>{e.preventDefault();void verifyEmployeeGoogleCode()});
$('employeeResendGoogleCode').onclick=async()=>{const b=$('employeeResendGoogleCode');b.disabled=true;try{const {data,error}=await sb.functions.invoke('finalize-employee-google-link',{body:{action:'resend_code'}});if(error){const d=await employeeFunctionError(error);throw Error(d.message)}if(!data?.success||data.stage!=='code_sent'||data.delivery!=='accepted_by_gmail_smtp')throw Error('لم يتم إصدار كود جديد. أعد تسجيل الدخول وحاول مرة أخرى.');$('employeeGoogleCode').value='';employeeAuthMessage('تم قبول إرسال رمز تأكيد جديد إلى '+(data.email_hint||'بريد Gmail المرتبط بحسابك')+'. استخدم أحدث كود وصلك فقط؛ صلاحيته 10 دقائق.');$('employeeGoogleCode')?.focus()}catch(x){employeeAuthMessage(x.message||'تعذر إرسال الكود.')}finally{b.disabled=false}};
const startRecoveryFromButton=async button=>{button.disabled=true;try{await startEmployeeGoogleRecovery()}catch(x){employeeAuthMessage(x.message||'تعذر بدء استعادة الحساب.')}finally{button.disabled=false}};
$('employeeUnlinkGoogle').onclick=async()=>{const b=$('employeeUnlinkGoogle');if(!confirm('سيتم فك هوية Google الحالية من حساب سيد فقط، مع الاحتفاظ بحساب الموظف وبياناته. بعد ذلك سيُطلب اختيار Gmail من جديد. هل تريد المتابعة؟'))return;b.disabled=true;try{await requireEmployeeAuthSession();const {data,error}=await sb.functions.invoke('finalize-employee-google-link',{body:{action:'unlink_google'}});if(error){const d=await employeeFunctionError(error);throw Error(d.message)}if(!data?.success||data.stage!=='google_unlinked')throw Error('لم يكتمل فك ربط Gmail.');employeeAuthMessage('تم فك ربط Gmail القديم. افتح اختيار Google لربط Gmail من جديد.');await startEmployeeGoogleLink()}catch(x){employeeAuthMessage(x.message||'تعذر فك ربط Gmail.')}finally{b.disabled=false}};$('employeeRecoveryButton').onclick=()=>startRecoveryFromButton($('employeeRecoveryButton'));$('employeeRecoveryContinueButton').onclick=()=>startRecoveryFromButton($('employeeRecoveryContinueButton'));
$('employeeResetPasswordForm').onsubmit=async e=>{e.preventDefault();const p=$('employeeResetPassword').value,c=$('employeeResetPasswordConfirm').value;if(!/^\d{10}$/.test(p)){employeeAuthMessage('كلمة المرور يجب أن تتكون من 10 أرقام بالضبط.');return}if(p!==c){employeeAuthMessage('تأكيد كلمة المرور غير مطابق.');return}const b=e.target.querySelector('button[type="submit"]');b.disabled=true;try{const {data,error}=await sb.functions.invoke('finalize-employee-google-link',{body:{action:'recover_password',password:p}});if(error){const d=await employeeFunctionError(error);throw Error(d.message)}await adoptEmployeeFreshSession(data);const {data:userData,error:userError}=await sb.auth.getUser();if(userError)throw userError;history.replaceState({},'',location.pathname);await showApp(userData.user)}catch(x){employeeAuthMessage(x.message||'تعذر استعادة كلمة المرور.')}finally{b.disabled=false}};

$('logout').onclick=()=>{try{sessionStorage.removeItem('khalifa-2027-welcome-shown');sessionStorage.removeItem('khalifa-active-game');localStorage.removeItem('khalifa-ahmed-game-pilot')}catch{}sb?.auth.signOut()};$('navigation').onclick=e=>{const b=e.target.closest('[data-page]');if(b){if(b.dataset.page!=='gamesRoom'){try{sessionStorage.removeItem('khalifa-active-game');sessionStorage.removeItem('khalifa-game-active');if(profile?.username==='ahmed.tiger')localStorage.removeItem('khalifa-ahmed-game-pilot')}catch{}}go(b.dataset.page)}};$('gameRoomXoLaunch')?.addEventListener('click',()=>openGameInFrame('./games/xo.html','لعبة XO - الخليفة'));$('gameRoomLudoLaunch')?.addEventListener('click',()=>openGameInFrame('./games/ludo.html','لعبة ليدو - الخليفة'));$('gameRoomBack')?.addEventListener('click',async()=>{try{sessionStorage.removeItem('khalifa-active-game');sessionStorage.removeItem('khalifa-game-active');if(profile?.username==='ahmed.tiger')localStorage.removeItem('khalifa-ahmed-game-pilot')}catch{}showGamesRoom();try{const {data:{session},error}=await sb.auth.getSession();if(error)throw error;if(!session){appUserId='';profile=null;role='employee';if(presenceChannel){sb.removeChannel(presenceChannel);presenceChannel=null}if(employeeNotificationsChannel){sb.removeChannel(employeeNotificationsChannel);employeeNotificationsChannel=null}$('app').classList.add('hidden');$('loginScreen').classList.remove('hidden')}}catch(error){console.warn('Session check after game:',error)}});
document.addEventListener('click',async e=>{const emp=e.target.closest('[data-employee]');if(emp){openEmployeeDetail(emp.dataset.employee);return}const del=e.target.closest('[data-notification-delete]');if(del){await deleteNotification(del.dataset.notificationDelete);return}const nr=e.target.closest('[data-notification-read]');if(nr){try{const {error}=await sb.from('notifications').update({read_at:new Date().toISOString()}).eq('id',nr.dataset.notificationRead).eq('employee_id',profile.id);if(error)throw error;await loadNotifications()}catch(x){fail(x)}}const j=e.target.closest('[data-jump]');if(j)go(j.dataset.jump);const officeScroll=e.target.closest('[data-office-scroll]');if(officeScroll){$(officeScroll.dataset.officeScroll)?.scrollIntoView({behavior:'smooth',block:'center'});return}const r=e.target.closest('[data-review]');if(r){const decision=r.dataset.status||'approved';if(['loan','cash_withdrawal','permission'].includes(r.dataset.review)&&!confirm(decision==='approved'?'تأكيد الموافقة على طلب '+(r.dataset.review==='loan'?'السلفة':'الإجازة')+'؟':'تأكيد رفض طلب '+(r.dataset.review==='loan'?'السلفة':'الإجازة')+'؟'))return;review(r.dataset.review,r.dataset.id,decision,r.dataset.notificationId)}});
async function issuePermanentPasswords(){if(!manager())return;const btn=$('issuePermanentPasswords');if(!confirm('سيتم تعيين كلمة مرور رقمية دائمة جديدة لكل حساب موظف نشط. هل تريد المتابعة؟'))return;btn.disabled=true;btn.textContent='جارٍ إصدار كلمات المرور...';const result=[];try{const people=await rows(sb.from('employees').select('id,name,username').eq('role','employee').eq('active',true).order('name'));for(const p of people){const password=temporaryPassword();try{const {data,error}=await sb.functions.invoke('reset-employee-password',{body:{employee_id:p.id,password}});if(error||!data?.success)throw error||new Error(data?.error||'تعذر التحديث');result.push({...p,password,status:'تم التحديث'});}catch(e){result.push({...p,password:null,status:e.message||'تعذر التحديث'});}}const body=result.map(x=>'<tr><td>'+esc(x.name)+'</td><td>'+esc(x.username||'—')+'</td><td>'+(x.password?'<strong>'+esc(x.password)+'</strong>':esc(x.status))+'</td></tr>').join('');$('presetCredentials').classList.remove('hidden');$('presetCredentials').innerHTML='<h3>كلمات المرور الرقمية الدائمة</h3><p>احتفظ بالجدول ووزّع كل كلمة مرور على صاحبها بشكل خاص. لن تنتهي صلاحيتها تلقائيًا، ولن تتغير عند تسجيل الخروج.</p><div class="table-wrap"><table><thead><tr><th>الموظف</th><th>اسم المستخدم</th><th>كلمة المرور · 12 رقمًا</th></tr></thead><tbody>'+body+'</tbody></table></div><button class="action" id="copyPermanentPasswords">نسخ بيانات الموظفين</button>';$('copyPermanentPasswords').onclick=()=>{const textRows=result.filter(x=>x.password).map(x=>x.name+' | '+x.username+' | '+x.password).join('\n');navigator.clipboard.writeText(textRows).then(()=>toast('تم نسخ كلمات المرور الجديدة'));};}catch(e){fail(e)}finally{btn.disabled=false;btn.textContent='إصدار كلمات مرور دائمة للأرقام التسعة';}}$('closeEmployeeDetail').onclick=()=>$('employeeDetailPanel').classList.add('hidden');$('previousWeek').onclick=()=>selectedEmployeeId&&openEmployeeDetail(selectedEmployeeId,shiftDate(selectedWeekStart,-7));$('currentWeek').onclick=()=>selectedEmployeeId&&openEmployeeDetail(selectedEmployeeId,new Date());$('nextWeek').onclick=()=>selectedEmployeeId&&openEmployeeDetail(selectedEmployeeId,shiftDate(selectedWeekStart,7));$('cancelEmployee').onclick=()=>{$('employeeCreatePanel').hidden=true;$('employeeCreatePanel').classList.add('hidden')};$('employeeForm').addEventListener('submit',createEmployee);
if($('attendanceAction'))$('attendanceAction').onclick=()=>performEmployeeAttendanceAction($('attendanceAction'),false);$('employeeOfficeAttendanceAction').onclick=()=>performEmployeeAttendanceAction($('employeeOfficeAttendanceAction'),true);$('employeeOfficeCheckoutAction').onclick=()=>{const button=$('employeeOfficeCheckoutAction');if(!button.dataset.id){toast('سجّل الحضور أولاً');return}performEmployeeAttendanceAction(button,true)};
$('loanForm').onsubmit=async e=>{e.preventDefault();try{const d=values(e.target);d.employee_id=profile.id;d.transaction_type='loan';d.status='pending';const {error}=await sb.from('loans').insert(d);if(error)throw error;e.target.reset();toast('تم إرسال طلب السلفة العادي');await loans()}catch(x){fail(x)}};
$('cashWithdrawalForm').onsubmit=async e=>{e.preventDefault();const button=$('cashWithdrawalConfirm');try{const wallet=String($('atmWalletDisplay')?.value||'').replace(/\D/g,'');const amount=Number($('atmAmount')?.value||0);if(!/^01[0125]\d{8}$/.test(wallet))throw Error('اكتب رقم محفظة صحيحًا مكوّنًا من 11 رقمًا.');if(![50,100,200].includes(amount))throw Error('اختار مبلغ 50 أو 100 أو 200 جنيه.');button.disabled=true;button.textContent='جارٍ إرسال الطلب...';const d={employee_id:profile.id,wallet_number:wallet,amount,reason:'طلب سحب سلفة من ماكينة الخليفة ATM',transaction_type:'cash_withdrawal',status:'pending'};const {error}=await sb.from('loans').insert(d);if(error)throw error;toast('تم إرسال طلب سحب فودافون كاش إلى حسين.');$('atmWalletDisplay').value='';$('atmAmount').value='';$('atmAmountHidden').value='';$('atmWalletHidden').value='';$('atmAmountSummary').textContent='لم يتم الاختيار';document.querySelectorAll('[data-atm-amount]').forEach(x=>x.classList.remove('selected'));await cashWithdrawals()}catch(x){fail(x)}finally{button.disabled=false;button.textContent='تأكيد طلب السحب'}};
$('permissionForm').onsubmit=async e=>{e.preventDefault();try{const d=values(e.target);d.employee_id=profile.id;const {error}=await sb.from('permissions').insert(d);if(error)throw error;e.target.reset();toast('تم إرسال طلب الإجازة');permissions()}catch(x){fail(x)}};
$('husseinSend').onclick=command;$('razanToggle').onclick=()=>{const panel=$('razanPanel');panel.classList.toggle('hidden');$('razanToggle').setAttribute('aria-expanded',String(!panel.classList.contains('hidden')))};$('husseinCommand').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();command()}});
$('employeeCashboxWithdraw')?.addEventListener('click',()=>go('cashWithdrawal'));
const atmDisplay=$('atmWalletDisplay');
$('atmKeypad')?.addEventListener('click',e=>{const key=e.target.closest('[data-atm-key]');if(!key||!atmDisplay)return;const value=atmDisplay.value.replace(/\D/g,'');if(key.dataset.atmKey==='clear')atmDisplay.value='';else if(key.dataset.atmKey==='back')atmDisplay.value=value.slice(0,-1);else if(value.length<11)atmDisplay.value=value+key.dataset.atmKey;$('atmWalletHidden').value=atmDisplay.value});
document.querySelectorAll('[data-atm-amount]').forEach(button=>button.addEventListener('click',()=>{document.querySelectorAll('[data-atm-amount]').forEach(x=>x.classList.toggle('selected',x===button));$('atmAmount').value=button.dataset.atmAmount;$('atmAmountHidden').value=button.dataset.atmAmount;$('atmAmountSummary').textContent=button.dataset.atmAmount+' جنيه'}));
$('atmClear')?.addEventListener('click',()=>{if(atmDisplay)atmDisplay.value='';if($('atmWalletHidden'))$('atmWalletHidden').value=''});
$('employeeOfficeAvatarUpload').onchange=async e=>{const file=e.target.files&&e.target.files[0];if(!file)return;try{await uploadEmployeeOfficeAvatar(file)}catch(err){fail(err);e.target.value=''}};$('employeeOfficeEnableNotifications').onclick=enableEmployeeOfficeNotifications;if($('enableManagerNotifications'))$('enableManagerNotifications').onclick=enableManagerNotifications;$('employeeOfficeManualUpdate').onclick=()=>{if(window.khalifaManualUpdate)window.khalifaManualUpdate();else location.reload()};if($('printReport'))$('printReport').onclick=()=>window.print();setInterval(()=>{const c=$('clock');if(c)c.textContent=new Date().toLocaleTimeString('ar-EG',{hour12:false,timeZone:'Africa/Cairo'})},1000);setInterval(()=>{if(profile&&manager())void refreshEmployeeLinkStatuses()},10000);setInterval(()=>{if(profile&&!manager())updateFridayAttendanceNotice('employeeOfficeFridayNotice',profile.id)},60000);init();
})();