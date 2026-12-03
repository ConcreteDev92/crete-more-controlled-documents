import {createClient} from "npm:@supabase/supabase-js@2.49.4";

const origin="https://concretedev92.github.io";
const base=origin+"/crete-more-controlled-documents/";
const administrator="crete.morellc@gmail.com";
const adminId="00f98ce0-e4fb-428c-b57d-815c363ec5e2";
const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization, apikey, content-type",
 "Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"no-store"};
const json=(body:unknown,status=200)=>Response.json(body,{status,headers});
const digest=async(value:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))),v=>v.toString(16).padStart(2,"0")).join("");
const uuid=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const check=(result:any)=>{if(result.error)throw Error("Database operation failed.");return result.data;};
async function emailMessage(key:string,recipient:string,subject:string,text:string,attachments?:{filename:string;content:string}[]){
 const token=Deno.env.get("RESEND_API_KEY"),from=Deno.env.get("FROM_EMAIL");
 if(!token||!from)return false;
 try{
  const r=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+token,
   "Content-Type":"application/json","Idempotency-Key":key},body:JSON.stringify({from,to:[recipient],subject,text,attachments}),
   signal:AbortSignal.timeout(10000)});
  return r.ok;
 }catch{return false;}
}
Deno.serve(async(request)=>{
 if(request.method==="OPTIONS")return new Response(null,{headers});
 if(request.method!=="POST")return json({error:"POST required."},405);
 try{
  const token=request.headers.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if(!token)return json({error:"Sign in with your verified research email."},401);
  const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false}});
  const {data:{user},error}=await db.auth.getUser(token);
  if(error||!user?.email||!user.email_confirmed_at)return json({error:"Verify your email and sign in first."},401);
  const email=user.email.toLowerCase(),isAdmin=user.id===adminId&&email===administrator;
  const raw=await request.text();
  if(raw.length>12000)return json({error:"Request is too long."},413);
  const body=JSON.parse(raw);
  const {action}=body;
  if(action==="invite")return json({error:"Action retired."},410);
  if(action==="list"||action==="decide"){
   if(!isAdmin)return json({error:"Administrator access required."},403);
   if(action==="list"){
    const result=await db.from("zw_da_applications").select("id,email,description,status,created_at,decided_at,admin_notified_at,decision_notified_at").order("created_at",{ascending:false}).limit(200);
    return json({applications:check(result)});
   }
   if(!uuid.test(body.id||"")||!["approved","denied"].includes(body.status))return json({error:"Choose an application and a decision."},400);
   const a=check(await db.rpc("zw_da_decide_application",{p_id:body.id,p_status:body.status}))[0];
   if(!a)return json({error:"Application unavailable or already decided differently."},409);
   const approved=a.status==="approved";
   const sent=!!a.decision_notified_at||await emailMessage("participation-decision-"+a.id,a.email,
    approved?"Concrete Failure Research — application approved":"Concrete Failure Research — application decision",
    approved?"Your project was approved. Sign in with the email and password you created: "+base+"delivery-auditor.html#sign-in"
     :"Thank you for your interest. Unfortunately, we are not accepting new projects at this time.");
   if(sent&&!a.decision_notified_at)check(await db.from("zw_da_applications").update({decision_notified_at:new Date().toISOString()}).eq("id",a.id));
   return json({status:a.status,email_sent:sent});
  }
  const hasPassword=check(await db.rpc("zw_da_has_login_password",{account_id:user.id}));
  if(!hasPassword)return json({error:"Create your account password first."},403);
  const agreement=check(await db.from("zw_da_agreement_versions").select("version,nda,use_text").order("revision",{ascending:false}).limit(1).single());
  const [ndaHash,useHash]=await Promise.all([digest(agreement.nda),digest(agreement.use_text)]);
  let signed=check(await db.from("zw_da_signatures").select("*").eq("user_id",user.id).eq("version",agreement.version).maybeSingle());
  const signature=()=>signed?.email===email&&signed.signed_at&&signed.nda_signature&&signed.use_signature?signed:null;
  async function activate(){
   if(!signature())return false;
   if(isAdmin)return true;
   check(await db.from("zw_da_invites").upsert({email,enabled:true},{onConflict:"email",ignoreDuplicates:true}));
   check(await db.from("zw_da_invites").update({enabled:true})
    .eq("email",email).eq("enabled",false).lt("account_removed_at",user.created_at));
   const recipient=check(await db.from("zw_da_invites").select("enabled").eq("email",email).single());
   if(!recipient.enabled)return false;
   check(await db.from("zw_da_applications").update({status:"approved",decided_at:new Date().toISOString()})
    .eq("user_id",user.id).eq("email",email).eq("status","pending"));
   return true;
  }
  if(action==="status"){
   const approved=await activate();
   return json({email,signed:!!signature(),approved,version:agreement.version,nda:agreement.nda,use:agreement.use_text,
    nda_hash:ndaHash,use_hash:useHash,application:signature()?{status:approved?"approved":"denied",notified:true}:null});
  }
  if(action==="sign"){
   if(signature())return json({signed:true,approved:await activate()});
   const name=typeof body.name==="string"?body.name.trim():"",address=typeof body.address==="string"?body.address.trim():"";
   if(name.length<3||name.length>200||address.length<8||address.length>1000||body.nda_signature?.trim()!==name||
     body.use_signature?.trim()!==name||body.nda_accept!==true||body.use_accept!==true||body.consent!==true)
    return json({error:"Enter your name and mailing address, accept both agreements, and type your exact name in both signature fields."},400);
   if(body.version!==agreement.version||body.nda_hash!==ndaHash||body.use_hash!==useHash)
    return json({error:"The agreements changed. Reload and review the current versions."},409);
   const ip=request.headers.get("cf-connecting-ip")||request.headers.get("x-real-ip")||
    request.headers.get("x-forwarded-for")?.split(",").pop()?.trim()||null;
   check(await db.from("zw_da_access").upsert({user_id:user.id,email,approved:false},
    {onConflict:"user_id",ignoreDuplicates:true}));
   const result=await db.from("zw_da_signatures").insert({user_id:user.id,email,version:agreement.version,legal_name:name,
    mailing_address:address,nda_text:agreement.nda,use_text:agreement.use_text,nda_hash:ndaHash,use_hash:useHash,
    nda_signature:name,use_signature:name,ip_address:ip,email_status:"pending"}).select("*").single();
   if(result.error&&result.error.code!=="23505")throw Error("Could not record agreements.");
   signed=result.error?check(await db.from("zw_da_signatures").select("*").eq("user_id",user.id).eq("version",agreement.version).maybeSingle()):result.data;
   if(!signature())return json({error:"The signed agreement belongs to a different verified email."},409);
   return json({signed:true,approved:await activate()});
  }
  if(action==="submit"){
   if(!signature())return json({error:"Sign both current agreements first."},403);
   return json({status:await activate()?"approved":"denied",email_sent:false});
  }
  return json({error:"Unknown request."},400);
 }catch{return json({error:"The request could not be completed. Please try again."},503);}
});
