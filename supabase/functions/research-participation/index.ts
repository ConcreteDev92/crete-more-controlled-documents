import {createClient} from "npm:@supabase/supabase-js@2.49.4";

const origin="https://concretedev92.github.io";
const base=origin+"/crete-more-controlled-documents/";
const administrator="crete.morellc@gmail.com";
const adminId="00f98ce0-e4fb-428c-b57d-815c363ec5e2";
const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization, apikey, content-type",
 "Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"no-store"};
const json=(body:unknown,status=200)=>Response.json(body,{status,headers});
const digest=async(value:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))),v=>v.toString(16).padStart(2,"0")).join("");
const encoded=(value:string)=>btoa(Array.from(new TextEncoder().encode(value),v=>String.fromCharCode(v)).join(""));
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
  if(action==="list"||action==="decide"||action==="invite"){
   if(!isAdmin)return json({error:"Administrator access required."},403);
   if(action==="invite"){
    const target=typeof body.email==="string"?body.email.trim().toLowerCase():"";
    if(target===administrator||target.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target))
     return json({error:"Enter a valid recipient email."},400);
    const link=await db.auth.admin.generateLink({type:"magiclink",email:target,options:{redirectTo:base+"delivery-auditor.html"}});
    if(link.error||!link.data.properties?.action_link)return json({error:"Could not create the invitation link."},503);
    check(await db.from("zw_da_invites").upsert({email:target,enabled:true}));
    const sent=await emailMessage("participation-invite-"+crypto.randomUUID(),target,"Concrete Failure Research — invitation",
     "You are authorized to participate in Concrete Failure Research. Open this private link to verify your email, create a password if needed, and complete both agreements.\n\n"+link.data.properties.action_link);
    return json({authorized:true,email_sent:sent});
   }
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
  const signature=()=>signed?.email===email?signed:null;
  const application=async()=>check(await db.from("zw_da_applications").select("*").eq("user_id",user.id).maybeSingle());
  if(action==="status"){
   const a=await application();
   return json({email,signed:!!signature(),version:agreement.version,nda:agreement.nda,use:agreement.use_text,
    nda_hash:ndaHash,use_hash:useHash,application:a?{status:a.status,notified:!!a.admin_notified_at}:null});
  }
  if(action==="sign"){
   if(signature())return json({signed:true});
   const name=typeof body.name==="string"?body.name.trim():"",address=typeof body.address==="string"?body.address.trim():"";
   if(name.length<3||name.length>200||address.length<8||address.length>1000||body.nda_signature?.trim()!==name||
     body.use_signature?.trim()!==name||body.nda_accept!==true||body.use_accept!==true||body.consent!==true)
    return json({error:"Enter your name and mailing address, accept both agreements, and type your exact name in both signature fields."},400);
   if(body.version!==agreement.version||body.nda_hash!==ndaHash||body.use_hash!==useHash)
    return json({error:"The agreements changed. Reload and review the current versions."},409);
   const ip=request.headers.get("cf-connecting-ip")||request.headers.get("x-real-ip")||
    request.headers.get("x-forwarded-for")?.split(",").pop()?.trim()||null;
   const result=await db.from("zw_da_signatures").insert({user_id:user.id,email,version:agreement.version,legal_name:name,
    mailing_address:address,nda_text:agreement.nda,use_text:agreement.use_text,nda_hash:ndaHash,use_hash:useHash,
    nda_signature:name,use_signature:name,ip_address:ip,email_status:"pending"});
   if(result.error&&result.error.code!=="23505")throw Error("Could not record agreements.");
   if(result.error){
    signed=check(await db.from("zw_da_signatures").select("*").eq("user_id",user.id).eq("version",agreement.version).maybeSingle());
    if(!signature())return json({error:"The signed agreement belongs to a different verified email."},409);
   }
   return json({signed:true});
  }
  if(action==="submit"){
   if(!signature())return json({error:"Sign both current agreements first."},403);
   let a=await application();
   if(!a){
    const description=typeof body.description==="string"?body.description.trim():"";
    if(description.length<20||description.length>3000)return json({error:"Enter a project description of 20 to 3,000 characters."},400);
    const result=await db.from("zw_da_applications").insert({user_id:user.id,email,signature_id:signed.id,description});
    if(result.error&&result.error.code!=="23505")throw Error("Could not save the application.");
    a=await application();
   }
   if(!a||a.email!==email)return json({error:"This application is associated with another email."},409);
   if(a.status!=="pending"||a.admin_notified_at)return json({status:a.status,email_sent:!!a.admin_notified_at});
   const record=check(await db.from("zw_da_signatures").select("*").eq("id",a.signature_id).eq("user_id",user.id).single());
   const proof="\n\nVersion: "+record.version+"\nName: "+record.legal_name+"\nAddress: "+record.mailing_address+
    "\nVerified email: "+record.email+"\nSigned: "+record.signed_at+"\nRecorded IP: "+(record.ip_address||"unavailable")+"\n";
   const link=base+"admin.html?application="+a.id;
   const delivered=await emailMessage("participation-request-"+a.id,administrator,"Concrete Failure Research — project application",
    "Applicant: "+email+"\n\nProject description:\n"+a.description+"\n\nApprove: "+link+"&decision=approved\nDeny: "+link+
    "&decision=denied\n\nSign into the administrator hub to review and confirm the decision.",[
    {filename:"Signed-NDA.txt",content:encoded(record.nda_text+proof+"Signature: "+record.nda_signature+"\nSHA-256: "+record.nda_hash)},
    {filename:"Signed-Software-Use-Agreement.txt",content:encoded(record.use_text+proof+"Signature: "+record.use_signature+"\nSHA-256: "+record.use_hash)},
   ]);
   if(delivered){
    check(await db.from("zw_da_applications").update({admin_notified_at:new Date().toISOString()}).eq("id",a.id));
    check(await db.from("zw_da_signatures").update({email_status:"sent"}).eq("id",record.id));
   }
   return json({status:"pending",email_sent:delivered});
  }
  return json({error:"Unknown request."},400);
 }catch{return json({error:"The request could not be completed. Please try again."},503);}
});
