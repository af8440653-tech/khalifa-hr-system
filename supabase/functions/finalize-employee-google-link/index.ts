import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"https://af8440653-tech.github.io","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return json({error:"Method not allowed"},405);
 try{
  const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),authorization=req.headers.get("Authorization");
  if(!url||!anon||!service||!authorization)return json({error:"Unauthorized"},401);
  const caller=createClient(url,anon,{global:{headers:{Authorization:authorization}},auth:{autoRefreshToken:false,persistSession:false}});
  const {data:authResult,error:authError}=await caller.auth.getUser(),callerUser=authResult?.user;
  if(authError||!callerUser)return json({error:"Unauthorized"},401);
  const admin=createClient(url,service,{auth:{autoRefreshToken:false,persistSession:false}});
  const {data:employee,error:employeeError}=await admin.from("employees").select("id,role,active").eq("user_id",callerUser.id).eq("active",true).maybeSingle();
  if(employeeError||!employee||employee.role!=="employee")return json({error:"هذا الإجراء متاح لحسابات الموظفين النشطة فقط."},403);
  const body=await req.json(),action=String(body.action??"");
  const {data:userResult,error:userError}=await admin.auth.admin.getUserById(callerUser.id),user=userResult?.user;
  if(userError||!user)return json({error:"تعذر التحقق من حساب الموظف."},401);
  const google=(user.identities??[]).find(identity=>identity.provider==="google");
  const email=String(google?.identity_data?.email??"").trim().toLowerCase();
  if(!google||!email||google.identity_data?.email_verified!==true)return json({error:"لم يتم التحقق من Gmail عبر Google. أعد عملية الربط."},400);
  if(action==="set_email"){
   if(user.app_metadata?.khalifa_google_linked===true)return json({error:"تم ربط Gmail لهذا الحساب بالفعل."},409);
   const {data:usersData,error:usersError}=await admin.auth.admin.listUsers({page:1,perPage:1000});
   if(usersError)return json({error:"تعذر التحقق من البريد الإلكتروني."},500);
   if(usersData.users.some(candidate=>candidate.id!==callerUser.id&&(candidate.email??"").toLowerCase()===email))return json({error:"حساب Gmail مستخدم بالفعل في حساب آخر."},409);
   if((user.email??"").toLowerCase()!==email){
    const {error:updateError}=await admin.auth.admin.updateUserById(callerUser.id,{email,email_confirm:true,app_metadata:{...(user.app_metadata??{}),khalifa_google_email_verified:true}});
    if(updateError){console.error("Google email update failed:",updateError);return json({error:"تعذر اعتماد Gmail على حساب الموظف."},409);}
   }else if(user.app_metadata?.khalifa_google_email_verified!==true||!user.email_confirmed_at){
    const {error:updateError}=await admin.auth.admin.updateUserById(callerUser.id,{email_confirm:true,app_metadata:{...(user.app_metadata??{}),khalifa_google_email_verified:true}});
    if(updateError)return json({error:"تعذر تجهيز حساب Gmail."},409);
   }
   return json({success:true,stage:"email_verified"});
  }
  if(action==="complete"){
   if((user.email??"").toLowerCase()!==email||!user.email_confirmed_at||user.app_metadata?.khalifa_google_email_verified!==true)return json({error:"لم يكتمل اعتماد Gmail بعد."},409);
   const {error:updateError}=await admin.auth.admin.updateUserById(callerUser.id,{app_metadata:{...(user.app_metadata??{}),khalifa_google_linked:true,khalifa_google_email_verified:false}});
   if(updateError)return json({error:"تعذر إنهاء ربط Gmail."},500);
   return json({success:true,stage:"complete"});
  }
  return json({error:"Invalid action"},400);
 }catch(error){console.error("Employee Google link finalization error:",error);return json({error:"تعذر إكمال ربط Gmail حاليًا."},500);}
});
