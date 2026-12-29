(()=>{
'use strict';
const $=id=>document.getElementById(id);
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let sb=null,me=null,contacts=[],conversations=[],favorites=new Set(),activeId=null,filter='all',liveChannel=null,sound=true,audio=null,loading=false;
const logo='./khalifa-logo.jpg?v=V1.10.24';
function toast(message){let node=$('waToast');if(!node){node=document.createElement('div');node.id='waToast';node.style.cssText='position:fixed;z-index:9999;bottom:22px;left:50%;transform:translateX(-50%);background:#26343c;color:#fff;padding:10px 18px;border-radius:10px;font:13px Cairo,Arial;box-shadow:0 5px 22px #0006;max-width:90vw;text-align:center';document.body.appendChild(node)}node.textContent=message;node.hidden=false;clearTimeout(node._timer);node._timer=setTimeout(()=>node.hidden=true,3000)}
function avatar(person,large){const size=large?'avatar lg':'avatar';if(person&&person.avatar_url)return '<div class="'+size+'"><img src="'+esc(person.avatar_url)+'" alt="'+esc(person.name||'')+'"></div>';const name=person?.name||'خ';return '<div class="'+size+'" style="background:#176b60">'+esc(name.trim().charAt(0)||'خ')+'</div>'}
function myAvatar(){const host=$('myAvatar');if(host)host.innerHTML=me?.avatar_url?'<img src="'+esc(me.avatar_url)+'" alt="">':esc((me?.name||'خ').trim().charAt(0))}
function fmtTime(value){if(!value)return '';return new Date(value).toLocaleTimeString('ar-EG',{hour:'2-digit',minute:'2-digit',timeZone:'Africa/Cairo'})}
function fmtDate(value){if(!value)return '';const d=new Date(value),now=new Date();if(d.toDateString()===now.toDateString())return 'اليوم';const y=new Date(now);y.setDate(y.getDate()-1);if(d.toDateString()===y.toDateString())return 'أمس';return d.toLocaleDateString('ar-EG',{day:'numeric',month:'short'})}
function beep(freq,duration){if(!sound)return;try{audio=audio||new (window.AudioContext||window.webkitAudioContext)();if(audio.state==='suspended')audio.resume();const o=audio.createOscillator(),g=audio.createGain();o.frequency.value=freq;g.gain.setValueAtTime(.045,audio.currentTime);g.gain.exponentialRampToValueAtTime(.001,audio.currentTime+duration);o.connect(g);g.connect(audio.destination);o.start();o.stop(audio.currentTime+duration)}catch{}}
function notifySound(){beep(660,.09);setTimeout(()=>beep(880,.11),90)}
function getMemberList(c){return c.members||[]}
function otherMember(c){return getMemberList(c).find(x=>x.employee_id!==me.id)?.employee||null}
function titleOf(c){if(c.kind==='company')return 'رجالة الخليفة';if(c.kind==='direct')return otherMember(c)?.name||'محادثة خاصة';return c.title||'مجموعة جديدة'}
function avatarOf(c){if(c.kind==='direct')return null;if(c.kind==='company')return {name:'رجالة الخليفة',avatar_url:logo};return {name:titleOf(c),avatar_url:null}}
function unreadOf(c){return Number(c.unread||0)}
function renderList(){
 const host=$('chatList'),q=($('searchInput')?.value||'').trim().toLowerCase();if(!host)return;
 const list=conversations.filter(c=>c.kind==='company').filter(c=>{
  if(filter==='unread'&&!unreadOf(c))return false;
  if(filter==='fav'&&!(c.kind==='direct'&&favorites.has(otherMember(c)?.id)))return false;
  if(filter==='group'&&c.kind==='direct')return false;
  return !q||titleOf(c).toLowerCase().includes(q)||getMemberList(c).some(m=>(m.employee?.name||'').toLowerCase().includes(q));
 });
 host.innerHTML='';
 if(!list.length)host.innerHTML='<div style="padding:26px 18px;text-align:center;color:#8696a0;font-size:13px">لا توجد محادثات مطابقة.</div>';
 list.forEach(c=>{
  const last=c.lastMessage,preview=last?(last.voice_path?'🎤 رسالة صوتية':last.image_path?'📷 صورة':(last.content||'رسالة')):'ابدأ المحادثة';
  const mine=last&&last.sender_employee_id===me.id;
  const item=document.createElement('div');item.className='chat-item'+(c.id===activeId?' active':'');item.dataset.id=c.id;
  item.innerHTML=avatar(avatarOf(c),false)+'<div class="chat-item-body"><div class="chat-item-top"><span class="chat-name">'+esc(titleOf(c))+(c.kind==='direct'&&favorites.has(otherMember(c)?.id)?' <span style="color:#00a884">★</span>':'')+'</span><span class="chat-time '+(unreadOf(c)?'unread':'')+'">'+esc(fmtDate(last?.created_at||c.last_message_at))+'</span></div><div class="chat-item-bottom"><span class="chat-preview">'+(mine?'أنت: ':'')+esc(preview)+'</span>'+(unreadOf(c)?'<span class="unread-badge">'+unreadOf(c)+'</span>':'')+'</div></div>';
  item.addEventListener('click',()=>openChat(c.id));host.appendChild(item);
 });
 // Direct/private chats are disabled; only the company group is shown.
}
function renderContacts(q=''){
 const host=$('waContactsArea');if(!host)return;
 if(filter!=='all'&&filter!=='fav'){host.innerHTML='';return}
 const visible=contacts.filter(c=>c.id!==me.id&&(!q||c.name.toLowerCase().includes(q))&&(filter!=='fav'||favorites.has(c.id)));
 host.innerHTML='<div class="contacts-heading">الموظفون · اضغط لفتح محادثة خاصة</div>'+visible.map(c=>'<div class="wa-contact-row" data-contact-id="'+esc(c.id)+'">'+avatar(c,false)+'<div class="wa-contact-meta"><b>'+esc(c.name)+'</b><small>'+esc(c.role==='employee'?'موظف':'إدارة')+'</small></div><span class="online-dot"></span></div>').join('');
 host.querySelectorAll('[data-contact-id]').forEach(el=>el.addEventListener('click',()=>void openOrCreateDirect(el.dataset.contactId)));
}
async function openOrCreateDirect(targetId){
 const existing=conversations.find(c=>c.kind==='direct'&&c.members.length===2&&c.members.some(m=>m.employee_id===me.id)&&c.members.some(m=>m.employee_id===targetId));
 if(existing){await openChat(existing.id);return}
 try{const {data,error}=await sb.rpc('wa_create_conversation',{p_kind:'direct',p_member_ids:[targetId],p_title:null});if(error)throw error;await loadConversations();await openChat(data)}
 catch(e){toast('تعذر فتح المحادثة الخاصة: '+(e.message||''))}
}
async function loadContacts(){const {data,error}=await sb.rpc('wa_list_contacts');if(error)throw error;contacts=data||[]}
async function loadFavorites(){const {data,error}=await sb.from('wa_favorites').select('favorite_employee_id').eq('employee_id',me.id);if(error)throw error;favorites=new Set((data||[]).map(x=>x.favorite_employee_id))}
async function loadConversations(){
 const {data:rows,error}=await sb.from('wa_conversations').select('id,kind,title,created_at,last_message_at').eq('kind','company').order('last_message_at',{ascending:false});if(error)throw error;
 const ids=(rows||[]).map(x=>x.id);if(!ids.length){conversations=[];renderList();return}
 const [membersResult,messagesResult]=await Promise.all([
  sb.from('wa_conversation_members').select('conversation_id,employee_id,last_read_at,employee:employees!wa_conversation_members_employee_id_fkey(id,name,avatar_url,role)').in('conversation_id',ids),
  sb.from('wa_messages').select('id,conversation_id,sender_employee_id,content,image_path,voice_path,created_at').in('conversation_id',ids).order('created_at',{ascending:false}).limit(1000)
 ]);
 if(membersResult.error)throw membersResult.error;if(messagesResult.error)throw messagesResult.error;
 const memberMap=new Map(),lastMap=new Map(),unreadMap=new Map();
 (membersResult.data||[]).forEach(m=>{if(!memberMap.has(m.conversation_id))memberMap.set(m.conversation_id,[]);memberMap.get(m.conversation_id).push(m)});
 (messagesResult.data||[]).forEach(m=>{if(!lastMap.has(m.conversation_id))lastMap.set(m.conversation_id,m)});
 const myReads=new Map((membersResult.data||[]).filter(m=>m.employee_id===me.id).map(m=>[m.conversation_id,m.last_read_at?new Date(m.last_read_at).getTime():0]));
 (messagesResult.data||[]).forEach(m=>{if(m.sender_employee_id===me.id)return;const readAt=myReads.get(m.conversation_id)||0;if(new Date(m.created_at).getTime()>readAt)unreadMap.set(m.conversation_id,(unreadMap.get(m.conversation_id)||0)+1)});
 conversations=(rows||[]).map(c=>({...c,members:memberMap.get(c.id)||[],lastMessage:lastMap.get(c.id)||null,unread:unreadMap.get(c.id)||0})).sort((a,b)=>(a.kind==='company'?-1:b.kind==='company'?1:0));
 renderList();
}
async function signedImage(path){if(!path)return null;const {data,error}=await sb.storage.from('employee-chat-images').createSignedUrl(path,3600);if(error)throw error;return data?.signedUrl||null}
async function renderMessages(items){
 const host=$('messagesArea');if(!host)return;host.innerHTML='<div class="date-divider">'+esc(titleOf(activeConversation||{}))+'</div><div class="encryption-banner">محادثات داخلية لأعضاء شركة الخليفة المشاركين.</div>';
 for(const m of items){
  const mine=m.sender_employee_id===me.id,sender=m.sender||{},row=document.createElement('div');row.className='msg-row '+(mine?'out':'in');
  let content='';
  if(activeConversation?.kind!=='direct')content+='<div class="msg-sender-name">'+(sender.avatar_url||mine&&me.avatar_url?'<img class="msg-sender-avatar" src="'+esc(sender.avatar_url||me.avatar_url)+'" alt="">':'')+esc(mine?'أنت':sender.name||'عضو')+'</div>';
  if(m.image_path){try{const url=await signedImage(m.image_path);content+='<a href="'+esc(url)+'" target="_blank" rel="noopener"><img src="'+esc(url)+'" alt="صورة" style="display:block;max-width:min(280px,65vw);max-height:300px;border-radius:7px;margin-bottom:5px"></a>'}catch{content+='<div class="msg-attachment">تعذر تحميل الصورة</div>'}}
  if(m.voice_path){try{const url=await signedImage(m.voice_path);content+='<div class="wa-voice-player"><span>🎤</span><audio controls preload="none" src="'+esc(url)+'"></audio></div>'}catch{content+='<div class="msg-attachment">تعذر تحميل الرسالة الصوتية</div>'}}
  if(m.content)content+='<span class="msg-text">'+esc(m.content)+'</span>';
  content+='<span class="msg-meta"><span>'+esc(fmtTime(m.created_at))+'</span>'+(mine?'<span class="tick-icon delivered">✓✓</span>':'')+'</span>';
  row.innerHTML='<div class="bubble">'+content+'</div>';host.appendChild(row);
 }
 host.scrollTop=host.scrollHeight;
}
let activeConversation=null,mediaRecorder=null,recordingStream=null,recordedChunks=[],recordingTimeout=null;

async function startVoiceRecording(){
 if(!activeId||mediaRecorder)return;
 if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){toast('تسجيل الرسائل الصوتية غير مدعوم في هذا المتصفح.');return}
 try{
  recordingStream=await navigator.mediaDevices.getUserMedia({audio:true});
  const preferred=['audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/mp4'].find(t=>MediaRecorder.isTypeSupported(t));
  mediaRecorder=new MediaRecorder(recordingStream,preferred?{mimeType:preferred}:undefined);recordedChunks=[];
  mediaRecorder.ondataavailable=e=>{if(e.data&&e.data.size)recordedChunks.push(e.data)};
  mediaRecorder.onstop=async()=>{const type=mediaRecorder?.mimeType||recordedChunks[0]?.type||'audio/webm';const blob=new Blob(recordedChunks,{type});recordingStream?.getTracks().forEach(t=>t.stop());recordingStream=null;mediaRecorder=null;$('recordingBar').style.display='none';$('sendMicBtn').classList.remove('recording');if(blob.size)await sendVoice(blob,type)};
  mediaRecorder.start(250);$('recordingBar').style.display='flex';$('sendMicBtn').classList.add('recording');toast('جاري تسجيل الرسالة الصوتية… ارفع إصبعك للإرسال');
  recordingTimeout=setTimeout(()=>stopVoiceRecording(),60000);
 }catch(e){recordingStream?.getTracks().forEach(t=>t.stop());recordingStream=null;mediaRecorder=null;toast('تعذر تشغيل الميكروفون. اسمح للمتصفح باستخدام الميكروفون.')}
}
function stopVoiceRecording(){if(recordingTimeout)clearTimeout(recordingTimeout);recordingTimeout=null;if(mediaRecorder&&mediaRecorder.state!=='inactive')mediaRecorder.stop()}
async function sendVoice(blob,type){
 if(!activeId)return;if(blob.size>5*1024*1024){toast('الرسالة الصوتية أكبر من 5 ميجابايت.');return}
 try{toast('جاري إرسال الرسالة الصوتية…');const ext=type.includes('ogg')?'ogg':type.includes('mp4')?'m4a':'webm';const path=me.id+'/voice-'+Date.now()+'-'+Math.random().toString(36).slice(2)+'.'+ext;
  const upload=await sb.storage.from('employee-chat-images').upload(path,blob,{contentType:type.split(';')[0],upsert:false});if(upload.error)throw upload.error;
  const ins=await sb.from('wa_messages').insert({conversation_id:activeId,sender_employee_id:me.id,content:'',voice_path:path});if(ins.error){await sb.storage.from('employee-chat-images').remove([path]);throw ins.error}
  await loadMessages();await loadConversations();beep(540,.08);
 }catch(e){toast('تعذر إرسال الرسالة الصوتية: '+(e.message||''))}
}

async function loadMessages(){
 if(!activeId)return;const {data,error}=await sb.from('wa_messages').select('id,conversation_id,sender_employee_id,content,image_path,voice_path,created_at,sender:employees!wa_messages_sender_employee_id_fkey(id,name,avatar_url)').eq('conversation_id',activeId).order('created_at',{ascending:true}).limit(500);
 if(error)throw error;await renderMessages(data||[]);
}
async function markRead(id){const {error}=await sb.rpc('wa_mark_conversation_read',{p_conversation_id:id});if(error)console.warn('WA mark read:',error)}
async function openChat(id){
 activeId=id;activeConversation=conversations.find(c=>c.id===id)||null;if(!activeConversation||activeConversation.kind!=='company')return;
 const p=avatarOf(activeConversation),av=$('activeAvatar');av.innerHTML=p?.avatar_url?'<img src="'+esc(p.avatar_url)+'" alt="">':esc((p?.name||'خ').charAt(0));av.style.background='#176b60';
 $('activeName').textContent=titleOf(activeConversation);$('activeStatus').textContent=activeConversation.kind==='direct'?'محادثة خاصة':(activeConversation.kind==='company'?'غرفة الشركة':'مجموعة · '+getMemberList(activeConversation).length+' أعضاء');
 $('emptyState').style.display='none';$('activeChat').classList.add('show');$('chatWindow').classList.add('mobile-open');
 const favBtn=$('favoriteToggleBtn');if(favBtn){favBtn.style.display=activeConversation.kind==='direct'?'flex':'none';favBtn.textContent=favorites.has(otherMember(activeConversation)?.id)?'★':'☆';favBtn.title=favorites.has(otherMember(activeConversation)?.id)?'إزالة من المفضلة':'إضافة للمفضلة'}
 try{await loadMessages();await markRead(id);await loadConversations()}catch(e){toast('تعذر تحميل الرسائل: '+(e.message||''))}
}
async function sendMessage(){
 if(!activeId||loading)return;const input=$('msgInput'),content=input.value.trim();if(!content)return;
 loading=true;const btn=$('sendMicBtn');btn.disabled=true;
 try{const {error}=await sb.from('wa_messages').insert({conversation_id:activeId,sender_employee_id:me.id,content:content});if(error)throw error;input.value='';updateSendIcon();beep(540,.08);await loadMessages();await loadConversations()}
 catch(e){toast('تعذر إرسال الرسالة: '+(e.message||''))}
 finally{loading=false;btn.disabled=false;input.focus()}
}
async function sendImage(file){
 if(!activeId||!file)return;if(!['image/jpeg','image/png','image/webp','image/gif'].includes(file.type)){toast('اختار صورة بصيغة JPG أو PNG أو WEBP أو GIF');return}if(file.size>5*1024*1024){toast('أقصى حجم للصورة 5 ميجابايت');return}
 try{toast('جاري رفع الصورة...');const ext=(file.name.split('.').pop()||'jpg').toLowerCase().replace(/[^a-z0-9]/g,'')||'jpg';const path=me.id+'/'+Date.now()+'-'+Math.random().toString(36).slice(2)+'.'+ext;
  const up=await sb.storage.from('employee-chat-images').upload(path,file,{contentType:file.type,upsert:false});if(up.error)throw up.error;
  const ins=await sb.from('wa_messages').insert({conversation_id:activeId,sender_employee_id:me.id,content:'',image_path:path});if(ins.error){await sb.storage.from('employee-chat-images').remove([path]);throw ins.error}
  beep(540,.08);await loadMessages();await loadConversations();toast('تم إرسال الصورة');
 }catch(e){toast('تعذر إرسال الصورة: '+(e.message||''))}
}
function updateSendIcon(){const has=!!$('msgInput').value.trim();$('micSvg').style.display=has?'none':'block';$('sendSvg').style.display=has?'block':'none'}
function showContactDialog(){
 let old=$('waContactsDialog');if(old)old.remove();
 const wrap=document.createElement('div');wrap.id='waContactsDialog';wrap.className='wa-dialog-overlay';
 const rows=contacts.filter(c=>c.id!==me.id).map(c=>'<label class="wa-contact-option"><input type="checkbox" value="'+esc(c.id)+'"><span class="wa-contact-avatar">'+(c.avatar_url?'<img src="'+esc(c.avatar_url)+'" alt="">':esc((c.name||'خ').charAt(0)))+'</span><span><b>'+esc(c.name)+'</b><small>'+esc(c.role==='employee'?'موظف':'إدارة')+'</small></span></label>').join('');
 wrap.innerHTML='<div class="wa-dialog"><h3>محادثة جديدة</h3><p>اختار موظفًا لمحادثة خاصة، أو أكثر من موظف لإنشاء مجموعة.</p><div class="wa-contact-options">'+rows+'</div><div class="wa-dialog-actions"><button type="button" class="wa-cancel">إلغاء</button><button type="button" class="wa-confirm">متابعة</button></div></div>';
 document.body.appendChild(wrap);wrap.querySelector('.wa-cancel').onclick=()=>wrap.remove();
 wrap.querySelector('.wa-confirm').onclick=async()=>{
  const selected=[...wrap.querySelectorAll('input:checked')].map(x=>x.value);if(!selected.length){toast('اختار شخصًا واحدًا على الأقل');return}
  const kind=selected.length===1?'direct':'group';let title=null;if(kind==='group'){title=prompt('اكتب اسم المجموعة:');if(!title||!title.trim())return}
  try{const {data,error}=await sb.rpc('wa_create_conversation',{p_kind:kind,p_member_ids:selected,p_title:title});if(error)throw error;wrap.remove();await loadConversations();await openChat(data)}
  catch(e){toast('تعذر إنشاء المحادثة: '+(e.message||''))}
 };
}
async function toggleFavorite(){
 if(!activeConversation||activeConversation.kind!=='direct')return;const target=otherMember(activeConversation)?.id;if(!target)return;
 try{if(favorites.has(target)){const {error}=await sb.from('wa_favorites').delete().eq('employee_id',me.id).eq('favorite_employee_id',target);if(error)throw error;favorites.delete(target)}else{const {error}=await sb.from('wa_favorites').insert({employee_id:me.id,favorite_employee_id:target});if(error)throw error;favorites.add(target)}
  $('favoriteToggleBtn').textContent=favorites.has(target)?'★':'☆';renderList();
 }catch(e){toast('تعذر تحديث المفضلة: '+(e.message||''))}
}
function setupRealtime(){
 if(liveChannel)sb.removeChannel(liveChannel);
 liveChannel=sb.channel('wa-chat-live-'+me.id).on('postgres_changes',{event:'INSERT',schema:'public',table:'wa_messages'},payload=>{
  const m=payload.new||{};if(m.sender_employee_id!==me.id)notifySound();
  if(m.conversation_id===activeId){void loadMessages();void markRead(activeId)}
  void loadConversations();
 }).subscribe(status=>{if(status==='CHANNEL_ERROR'||status==='TIMED_OUT')console.warn('WA realtime:',status)});
}
function addDialogStyles(){
 const style=document.createElement('style');style.textContent='.avatar img,.avatar.lg img,.wa-contact-avatar img{width:100%;height:100%;object-fit:cover;border-radius:50%;display:block}.wa-dialog-overlay{position:fixed;inset:0;background:#0009;z-index:1000;display:grid;place-items:center;padding:18px}.wa-dialog{width:min(440px,100%);max-height:85dvh;overflow:auto;background:#17242c;border:1px solid #35454e;border-radius:14px;padding:18px;color:#e9edef;font-family:Cairo,Arial}.wa-dialog h3{margin:0 0 5px}.wa-dialog p{font-size:12px;color:#9eacb5;margin-bottom:12px}.wa-contact-options{display:grid;gap:4px;max-height:55dvh;overflow:auto}.wa-contact-option{display:flex;align-items:center;gap:10px;padding:9px;border-radius:9px;background:#202c33;cursor:pointer}.wa-contact-option input{accent-color:#00a884}.wa-contact-avatar{width:38px;height:38px;border-radius:50%;background:#176b60;display:grid;place-items:center;overflow:hidden}.wa-contact-option small{display:block;color:#9eacb5;font-size:11px}.wa-dialog-actions{display:flex;gap:8px;justify-content:flex-end;margin-top:15px}.wa-dialog-actions button{border:0;border-radius:8px;padding:9px 16px;font:700 13px Cairo;cursor:pointer}.wa-cancel{background:#35434b;color:#fff}.wa-confirm{background:#00a884;color:#062a24}.wa-error{padding:18px;text-align:center;color:#ffd0d0;font:14px Cairo}.chat-header-actions{display:flex;align-items:center;gap:6px}#callOverlay,#videoCallBtn,#voiceCallBtn{display:none!important}#attachMenu{display:none!important}';
 document.head.appendChild(style);
}
async function init(){
 addDialogStyles();
 if(!window.supabase||!window.KHALIFA_SUPABASE_URL||!window.KHALIFA_SUPABASE_ANON_KEY){$('chatList').innerHTML='<div class="wa-error">إعدادات الاتصال غير متاحة.</div>';return}
 sb=window.supabase.createClient(window.KHALIFA_SUPABASE_URL,window.KHALIFA_SUPABASE_ANON_KEY,{auth:{storageKey:'sb-bhziigtzxgusicauqqkn-auth-token',persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
 try{
  const {data:{session},error:sessionError}=await sb.auth.getSession();if(sessionError)throw sessionError;if(!session){$('chatList').innerHTML='<div class="wa-error">انتهت جلسة الدخول. ارجع لصفحة البرنامج وسجّل الدخول مرة أخرى.</div>';return}
  const {data:userData,error:userError}=await sb.auth.getUser();if(userError)throw userError;
  const {data:person,error:personError}=await sb.from('employees').select('id,name,avatar_url,role,active').eq('user_id',userData.user.id).eq('active',true).maybeSingle();if(personError)throw personError;if(!person)throw Error('لا يوجد ملف موظف نشط مرتبط بهذا الحساب.');
  me=person;myAvatar();await loadContacts();await loadFavorites();await loadConversations();setupRealtime();
  const requested=new URLSearchParams(location.search).get('chat');if(requested&&conversations.some(c=>c.id===requested))await openChat(requested);
 }catch(e){console.error('Khalifa WhatsApp init:',e);$('chatList').innerHTML='<div class="wa-error">تعذر فتح المحادثات: '+esc(e.message||'خطأ غير معروف')+'</div>'}
}
$('newChatBtn').style.display='none';
$('soundToggleBtn').addEventListener('click',()=>{sound=!sound;$('soundOnSvg').style.display=sound?'block':'none';$('soundOffSvg').style.display=sound?'none':'block';toast(sound?'تم تفعيل صوت الرسائل':'تم كتم صوت الرسائل')});
$('searchInput').addEventListener('input',renderList);
document.querySelectorAll('.filter-chip').forEach(b=>b.addEventListener('click',()=>{document.querySelectorAll('.filter-chip').forEach(x=>x.classList.remove('active'));b.classList.add('active');filter=b.dataset.filter;renderList()}));
$('backBtn').addEventListener('click',()=>$('chatWindow').classList.remove('mobile-open'));
$('favoriteToggleBtn')?.addEventListener('click',toggleFavorite);
$('msgInput').addEventListener('input',updateSendIcon);
$('msgInput').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();void sendMessage()}});
$('sendMicBtn').addEventListener('pointerdown',e=>{if($('msgInput').value.trim())return;e.preventDefault();$('sendMicBtn').setPointerCapture?.(e.pointerId);void startVoiceRecording()});$('sendMicBtn').addEventListener('pointerup',e=>{if(mediaRecorder){e.preventDefault();stopVoiceRecording()}});$('sendMicBtn').addEventListener('pointercancel',()=>{if(mediaRecorder)stopVoiceRecording()});$('sendMicBtn').addEventListener('click',()=>{if($('msgInput').value.trim())void sendMessage()});
$('emojiBtn').addEventListener('click',e=>{e.stopPropagation();$('emojiPicker').classList.toggle('show')});
['😀','😂','😍','👍','❤️','🔥','🙏','👏','🎉','😎','😢','🤝','✅','💯','🌟','🚀','💼','⏰'].forEach(em=>{const b=document.createElement('button');b.className='emoji-btn';b.type='button';b.textContent=em;b.onclick=()=>{$('msgInput').value+=$('msgInput').value?' '+em:em;updateSendIcon();$('msgInput').focus()};$('emojiPicker').appendChild(b)});
const picker=document.createElement('input');picker.type='file';picker.accept='image/jpeg,image/png,image/webp,image/gif';picker.hidden=true;picker.id='waImagePicker';document.body.appendChild(picker);$('attachBtn').addEventListener('click',()=>{if(!activeId){toast('افتح محادثة أولاً');return}picker.click()});picker.addEventListener('change',()=>{if(picker.files?.[0])void sendImage(picker.files[0]);picker.value=''});
document.addEventListener('click',e=>{if(!e.target.closest('#emojiBtn')&&!e.target.closest('#emojiPicker'))$('emojiPicker').classList.remove('show')});
window.addEventListener('beforeunload',()=>{if(mediaRecorder)stopVoiceRecording();if(sb&&liveChannel)sb.removeChannel(liveChannel)});
init();
})();