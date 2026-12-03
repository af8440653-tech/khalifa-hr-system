import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const corsHeaders = {"Access-Control-Allow-Origin":"https://af8440653-tech.github.io","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...corsHeaders,"Content-Type":"application/json"}});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:corsHeaders});
 if(req.method!=="POST")return json({error:"Method not allowed"},405);
 try{
  const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!url||!anon||!service)return json({error:"Server configuration missing"},500);
  const body=await req.json(),login=String(body.username??"").trim().toLowerCase(),password=String(body.password??"");
  const isEmail=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(login),isUsername=/^[a-z0-9._-]{3,40}$/.test(login);
  if((!isEmail&&!isUsername)||!password)return json({error:"اسم المستخدم أو كلمة المرور غير صحيحة."},400);
  const admin=createClient(url,service,{auth:{autoRefreshToken:false,persistSession:false}});
  let userId:string|null=null;
  if(isEmail){
   const {data,error}=await admin.auth.admin.listUsers({page:1,perPage:1000});
   if(error)return json({error:"تعذر تسجيل الدخول حاليًا."},500);
   userId=data.users.find(u=>(u.email??"").toLowerCase()===login)?.id??null;
  }else{
   const {data:person,error}=await admin.from("employees").select("user_id,role").eq("username",login).eq("active",true).maybeSingle();
   if(error)return json({error:"تعذر تسجيل الدخول حاليًا."},500);
   if(person?.role==="employee")userId=person.user_id??null;
  }
  if(!userId)return json({error:"اسم المستخدم أو كلمة المرور غير صحيحة."},401);
  const {data:person,error:personError}=await admin.from("employees").select("id,user_id").eq("user_id",userId).eq("active",true).eq("role","employee").maybeSingle();
  if(personError||!person?.user_id)return json({error:"اسم المستخدم أو كلمة المرور غير صحيحة."},401);
  const {data:userResult,error:userError}=await admin.auth.admin.getUserById(userId),email=userResult?.user?.email;
  if(userError||!email||!userResult.user.email_confirmed_at)return json({error:"اسم المستخدم أو كلمة المرور غير صحيحة."},401);
  const client=createClient(url,anon,{auth:{autoRefreshToken:false,persistSession:false}});
  const {data,error}=await client.auth.signInWithPassword({email,password});
  if(error||!data.session)return json({error:"اسم المستخدم أو كلمة المرور غير صحيحة."},401);
  const {error:markError}=await admin.from("employees").update({last_portal_login_at:new Date().toISOString()}).eq("id",person.id).eq("user_id",userId).eq("active",true).eq("role","employee");
  if(markError)console.error("Employee portal login marker update failed:",markError);
  return json({access_token:data.session.access_token,refresh_token:data.session.refresh_token,expires_in:data.session.expires_in,token_type:data.session.token_type});
 }catch(error){console.error("Employee login failed:",error);return json({error:"تعذر تسجيل الدخول حاليًا. حاول مرة أخرى."},500)}
});
