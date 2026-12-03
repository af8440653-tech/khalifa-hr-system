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
  const body=await req.json(),password=String(body.password??"");
  if(password.length<12||password.length>128)return json({error:"كلمة المرور يجب أن تكون من 12 إلى 128 حرفًا."},400);
  const {data:userResult,error:userError}=await admin.auth.admin.getUserById(callerUser.id),user=userResult?.user;
  if(userError||!user)return json({error:"تعذر التحقق من حساب الموظف."},401);
  if(user.app_metadata?.khalifa_google_linked===true)return json({error:"تم ربط Gmail لهذا الحساب بالفعل ولا يمكن تغييره من هذه الصفحة."},409);
  const google=(user.identities??[]).find(identity=>identity.provider==="google");
  const email=String(google?.identity_data?.email??"").trim().toLowerCase();
  if(!google||!email||google.identity_data?.email_verified!==true)return json({error:"لم يتم التحقق من Gmail عبر Google. أعد عملية الربط."},400);
  const {data:usersData,error:usersError}=await admin.auth.admin.listUsers({page:1,perPage:1000});
  if(usersError)return json({error:"تعذر التحقق من البريد الإلكتروني."},500);
  if(usersData.users.some(candidate=>candidate.id!==callerUser.id&&(candidate.email??"").toLowerCase()===email))return json({error:"حساب Gmail مستخدم بالفعل في حساب آخر. استخدم Gmail مختلفًا أو تواصل مع الإدارة."},409);
  const {error:updateError}=await admin.auth.admin.updateUserById(callerUser.id,{email,email_confirm:true,password,app_metadata:{...(user.app_metadata??{}),khalifa_google_linked:true}});
  if(updateError){console.error("Google link finalization failed:",updateError);return json({error:"تعذر حفظ ربط Gmail وكلمة المرور. تأكد أن Gmail غير مرتبط بحساب آخر."},409);}
  return json({success:true});
 }catch(error){console.error("Google link finalization error:",error);return json({error:"تعذر إكمال ربط Gmail حاليًا."},500);}
});
