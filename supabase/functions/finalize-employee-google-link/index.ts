import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@7.0.10";
const cors={"Access-Control-Allow-Origin":"https://af8440653-tech.github.io","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
const makeCode=()=>String(crypto.getRandomValues(new Uint32Array(1))[0]%1000000).padStart(6,"0");
const hashCode=async(uid:string,code:string,pepper:string)=>{const b=new TextEncoder().encode(pepper+":"+uid+":"+code);const d=await crypto.subtle.digest("SHA-256",b);return Array.from(new Uint8Array(d)).map(x=>x.toString(16).padStart(2,"0")).join("");};
async function sendCode(to:string,code:string){
 const pass=Deno.env.get("GMAIL_APP_PASSWORD")?.replace(/\s/g,"");const from="af8440653@gmail.com";
 if(!pass)throw new Error("GMAIL_APP_PASSWORD missing");
 const mail=nodemailer.createTransport({host:"smtp.gmail.com",port:465,secure:true,auth:{user:from,pass},connectionTimeout:15000,greetingTimeout:10000,socketTimeout:20000});
 try{await mail.sendMail({from:`شركة الخليفة <${from}>`,to,subject:"كود تأكيد ربط Gmail - شركة الخليفة",text:`كود تأكيد ربط حسابك هو ${code}. صالح لمدة 10 دقائق. لا تشاركه مع أي شخص.`,html:`<div dir="rtl" style="font-family:Arial;line-height:2"><h2>شركة الخليفة</h2><p>أدخل الكود التالي لتأكيد ربط Gmail بحساب الموظف:</p><div style="font-size:30px;font-weight:bold;letter-spacing:6px;padding:14px;background:#f3f5f8;text-align:center">${code}</div><p>الكود صالح لمدة 10 دقائق. لا تشاركه مع أي شخص.</p></div>`});}finally{mail.close();}
}
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return json({error:"Method not allowed"},405);
 try{
  const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),auth=req.headers.get("Authorization");
  if(!url||!anon||!service||!auth)return json({error:"سجّل الدخول أولاً."},401);
  const caller=createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{autoRefreshToken:false,persistSession:false}});
  const {data:authData,error:authErr}=await caller.auth.getUser();const uid=authData?.user?.id;
  if(authErr||!uid)return json({error:"انتهت جلسة الدخول. سجّل الدخول مرة أخرى."},401);
  const admin=createClient(url,service,{auth:{autoRefreshToken:false,persistSession:false}});
  const {data:employee,error:empErr}=await admin.from("employees").select("id,username,role,active").eq("user_id",uid).eq("active",true).maybeSingle();
  if(empErr||!employee||employee.role!=="employee")return json({error:"الربط متاح للموظفين النشطين فقط."},403);
  const createFreshSession=async(email:string,password:string)=>{const sessionClient=createClient(url,anon,{auth:{autoRefreshToken:false,persistSession:false}});const {data,error}=await sessionClient.auth.signInWithPassword({email,password});if(error||!data.session){console.error("fresh employee session creation failed",error);throw new Error("تم حفظ كلمة المرور، لكن تعذر إنشاء جلسة دخول جديدة. سجّل الدخول مرة أخرى بكلمة المرور الجديدة.");}return {access_token:data.session.access_token,refresh_token:data.session.refresh_token,expires_in:data.session.expires_in,token_type:data.session.token_type};};
  const saveRegistry=async(values:Record<string,unknown>)=>{const {error}=await admin.from("employee_account_registry").upsert({employee_id:employee.id,user_id:uid,username:employee.username,...values,updated_at:new Date().toISOString()},{onConflict:"employee_id"});if(error){console.error("employee account registry update",error);throw new Error("تعذر حفظ سجل ربط الحساب في السحابة.");}};
  const {data:userData,error:userErr}=await admin.auth.admin.getUserById(uid);const user=userData?.user;
  if(userErr||!user)return json({error:"تعذر التحقق من الحساب."},401);
  const body=await req.json(),action=String(body.action??"");
  if(action==="unlink_google"){
   const {data:identityData,error:identityErr}=await caller.auth.getUserIdentities();
   if(identityErr)return json({error:"تعذر قراءة وسائل الدخول لهذا الحساب."},500);
   const identities=identityData?.identities??[],googleIdentity=identities.find(i=>i.provider==="google");
   if(!googleIdentity)return json({error:"لا يوجد Gmail مرتبط بهذا الحساب حاليًا."},404);
   if(identities.length<2)return json({error:"لا يمكن فك Gmail قبل التأكد من وجود وسيلة دخول أخرى للحساب."},409);
   const {error:unlinkErr}=await caller.auth.unlinkIdentity(googleIdentity);
   if(unlinkErr){console.error("Google identity unlink",unlinkErr);return json({error:"تعذر فك ربط Gmail. لم يتم تغيير بيانات الحساب."},409);}
   const {error:metaErr}=await admin.auth.admin.updateUserById(uid,{app_metadata:{...(user.app_metadata??{}),khalifa_google_linked:false,khalifa_google_email_verified:false,khalifa_initial_password_set:false,khalifa_google_password_set:false,khalifa_google_link_code_hash:null,khalifa_google_link_code_expires:null,khalifa_google_link_code_attempts:null,khalifa_google_link_completed_at:null}});
   if(metaErr)return json({error:"تم فك الهوية لكن تعذر تحديث حالة الربط. أعد تحميل الصفحة."},500);
   await saveRegistry({google_email:null,google_identity_id:null,link_status:"not_linked",linked_at:null});
   return json({success:true,stage:"google_unlinked"});
  }
  if(action==="set_initial_password"){
   const password=String(body.password??"");
   if(!/^\d{10}$/.test(password))return json({error:"كلمة المرور يجب أن تتكون من 10 أرقام بالضبط."},400);
   if(user.app_metadata?.khalifa_google_linked===true)return json({error:"هذا الحساب مرتبط بالفعل. استخدم مسار استعادة كلمة المرور عند النسيان."},409);
   const linkedGoogle=(user.identities??[]).some(i=>i.provider==="google");
   if(!linkedGoogle)return json({error:"اربط Gmail أولاً قبل إنشاء كلمة المرور الشخصية."},409);
   const {error:passwordErr}=await admin.auth.admin.updateUserById(uid,{password,app_metadata:{...(user.app_metadata??{}),khalifa_initial_password_set:true}});
   if(passwordErr){console.error("initial employee password save",passwordErr);return json({error:"تعذر حفظ كلمة المرور الجديدة."},500);}
   await saveRegistry({password_set_at:new Date().toISOString()});
   return json({success:true,stage:"initial_password_saved"});
  }
  if(action==="status"){
   const {data:registry,error:registryErr}=await admin.from("employee_account_registry").select("link_status").eq("employee_id",employee.id).maybeSingle();
   if(registryErr)return json({error:"تعذر قراءة حالة ربط Gmail."},500);
   const hasGoogle=(user.identities??[]).some(i=>i.provider==="google");
   const linked=hasGoogle&&(user.app_metadata?.khalifa_google_linked===true||registry?.link_status==="linked");
   const linkPending=hasGoogle&&!linked&&["pending","verified"].includes(String(registry?.link_status??""));return json({success:true,google_linked:linked,has_google_identity:hasGoogle,link_pending:linkPending,initial_password_set:user.app_metadata?.khalifa_initial_password_set===true});
  }
   const {data:registry,error:registryErr}=await admin.from("employee_account_registry").select("link_status").eq("employee_id",employee.id).maybeSingle();
   if(registryErr)return json({error:"تعذر قراءة حالة ربط Gmail."},500);
   const hasGoogle=(user.identities??[]).some(i=>i.provider==="google");
   const linked=hasGoogle&&(user.app_metadata?.khalifa_google_linked===true||registry?.link_status==="linked");
   return json({success:true,google_linked:linked,has_google_identity:hasGoogle});
  }
  const google=(user.identities??[]).find(i=>i.provider==="google");
  const email=String(google?.identity_data?.email??"").trim().toLowerCase();
  if(!google||!email||google.identity_data?.email_verified!==true)return json({error:"لم يتم التحقق من حساب Google. اختر Gmail ووافق على الربط أولاً."},400);
  if(action==="set_email"){
   if(user.app_metadata?.khalifa_google_linked===true)return json({success:true,stage:"already_linked"});
   const {data:users,error:usersErr}=await admin.auth.admin.listUsers({page:1,perPage:1000});
   if(usersErr)return json({error:"تعذر التحقق من البريد."},500);
   if(users.users.some(u=>u.id!==uid&&(u.email??"").toLowerCase()===email))return json({error:"هذا Gmail مستخدم بالفعل في حساب آخر."},409);
   const code=makeCode(),meta=user.app_metadata??{},now=Date.now();
   const next={...meta,khalifa_google_email_verified:false,khalifa_google_link_code_hash:await hashCode(uid,code,service),khalifa_google_link_code_expires:new Date(now+600000).toISOString(),khalifa_google_link_code_attempts:0,khalifa_google_link_code_sent_at:new Date(now).toISOString()};
   const {error:updateErr}=await admin.auth.admin.updateUserById(uid,{email,email_confirm:false,app_metadata:next});
   if(updateErr){console.error("pending Gmail update",updateErr);return json({error:"تعذر تجهيز Gmail لهذا الحساب."},409);}
   await saveRegistry({google_email:email,google_identity_id:google.id,link_status:"pending",linked_at:null});
   try{await sendCode(email,code);}catch(mailErr){console.error("Gmail confirmation send failed",mailErr);return json({error:"تعذر إرسال كود التأكيد. اضغط ربط Gmail مرة أخرى لإعادة المحاولة."},502);}
   return json({success:true,stage:"code_sent",email_hint:email.replace(/^(.{2}).*(@.*)$/,"$1•••$2")});
  }
  if(action==="verify_email_code"){
   const code=String(body.code??"").trim(),meta=user.app_metadata??{},expiry=Date.parse(String(meta.khalifa_google_link_code_expires??"")),attempts=Number(meta.khalifa_google_link_code_attempts??0);
   if(meta.khalifa_google_email_verified===true&&user.email_confirmed_at)return json({success:true,stage:"email_verified"});
   if(!/^\d{6}$/.test(code))return json({error:"اكتب كود التأكيد المكوّن من 6 أرقام."},400);
   if(!meta.khalifa_google_link_code_hash||!Number.isFinite(expiry)||expiry<Date.now())return json({error:"انتهت صلاحية الكود. اضغط ربط Gmail لإرسال كود جديد."},410);
   if(attempts>=5)return json({error:"تم تجاوز عدد المحاولات. أعد إرسال كود جديد."},429);
   if(await hashCode(uid,code,service)!==meta.khalifa_google_link_code_hash){
    await admin.auth.admin.updateUserById(uid,{app_metadata:{...meta,khalifa_google_link_code_attempts:attempts+1}});
    return json({error:"كود التأكيد غير صحيح."},400);
   }
   const {error:confirmErr}=await admin.auth.admin.updateUserById(uid,{email_confirm:true,app_metadata:{...meta,khalifa_google_email_verified:true,khalifa_google_link_code_hash:null,khalifa_google_link_code_expires:null,khalifa_google_link_code_attempts:null}});
   if(confirmErr)return json({error:"تعذر تأكيد Gmail. حاول مرة أخرى."},500);
   await saveRegistry({google_email:email,google_identity_id:google.id,link_status:"verified"});
   return json({success:true,stage:"email_verified"});
  }
  if(action==="set_password"){
   const password=String(body.password??"");
   if(!/^\d{10}$/.test(password))return json({error:"كلمة المرور يجب أن تتكون من 10 أرقام بالضبط."},400);
   if(user.app_metadata?.khalifa_google_email_verified!==true||!user.email_confirmed_at||(user.email??"").toLowerCase()!==email)return json({error:"أكد Gmail بالكود المرسل أولاً."},409);
   const {error:updateErr}=await admin.auth.admin.updateUserById(uid,{password,app_metadata:{...(user.app_metadata??{}),khalifa_google_password_set:true,khalifa_initial_password_set:true}});
   if(updateErr){console.error("new password save",updateErr);return json({error:"تعذر حفظ كلمة المرور الجديدة."},500);}
   await saveRegistry({password_set_at:new Date().toISOString(),google_email:email,google_identity_id:google.id,link_status:"verified"});
   const session=await createFreshSession(user.email!,password);
   return json({success:true,stage:"password_saved",session});
  }
  if(action==="recover_password"){
   const password=String(body.password??"");
   if(!/^\d{10}$/.test(password))return json({error:"كلمة المرور يجب أن تتكون من 10 أرقام بالضبط."},400);
   const canRecover=user.app_metadata?.khalifa_google_linked===true||user.app_metadata?.khalifa_google_email_verified===true;
   if(!canRecover)return json({error:"هذا الحساب لم يكتمل ربط Gmail به. سجّل بالبيانات القديمة أولاً."},403);
   const {error:recoverErr}=await admin.auth.admin.updateUserById(uid,{password,email_confirm:true,app_metadata:{...(user.app_metadata??{}),khalifa_google_linked:true,khalifa_google_email_verified:false,khalifa_google_password_set:false,khalifa_google_link_code_hash:null,khalifa_google_link_code_expires:null,khalifa_google_link_code_attempts:null,khalifa_google_link_completed_at:new Date().toISOString()}});
   if(recoverErr)return json({error:"تعذر تحديث كلمة المرور. حاول مرة أخرى."},500);
   await saveRegistry({google_email:email,google_identity_id:google.id,link_status:"linked",linked_at:new Date().toISOString(),password_set_at:new Date().toISOString()});
   const session=await createFreshSession(user.email!,password);
   return json({success:true,stage:"password_recovered",session});
  }
  if(action==="complete"){
   if(user.app_metadata?.khalifa_google_linked===true)return json({success:true,stage:"complete"});
   if(user.app_metadata?.khalifa_google_email_verified!==true||user.app_metadata?.khalifa_initial_password_set!==true||!user.email_confirmed_at)return json({error:"أنشئ كلمة المرور الشخصية وأكد Gmail أولاً."},409);
   const {error:finishErr}=await admin.auth.admin.updateUserById(uid,{app_metadata:{...(user.app_metadata??{}),khalifa_google_linked:true,khalifa_google_email_verified:false,khalifa_google_password_set:false,khalifa_initial_password_set:false,khalifa_google_link_code_hash:null,khalifa_google_link_code_expires:null,khalifa_google_link_code_attempts:null,khalifa_google_link_completed_at:new Date().toISOString()}});
   if(finishErr)return json({error:"تم حفظ كلمة المرور لكن تعذر إنهاء الربط. حاول مرة أخرى."},500);
   await saveRegistry({google_email:email,google_identity_id:google.id,link_status:"linked",linked_at:new Date().toISOString()});
   return json({success:true,stage:"complete",email_notice_sent:true});
  }
  return json({error:"طلب غير معروف."},400);
 }catch(error){console.error("Google linking error",error);return json({error:"تعذر إكمال ربط Gmail حاليًا. حاول مرة أخرى."},500);}
});