import {createClient} from "npm:@supabase/supabase-js@2.49.4";
const origin="https://concretedev92.github.io";
const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"no-store"};
const j=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{...headers,"Content-Type":"application/json"}});
const hash=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)))).map(x=>x.toString(16).padStart(2,"0")).join("");
const b64=(s:string)=>btoa(Array.from(new TextEncoder().encode(s),b=>String.fromCharCode(b)).join(""));
const cipherKey=async()=>crypto.subtle.importKey("raw",await crypto.subtle.digest("SHA-256",new TextEncoder().encode("delivery-license-v1:"+Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"))),"AES-GCM",false,["encrypt","decrypt"]);
const encryptKey=async(key:string)=>{const iv=crypto.getRandomValues(new Uint8Array(12));const encrypted=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv},await cipherKey(),new TextEncoder().encode(key)));return Array.from(iv,b=>b.toString(16).padStart(2,"0")).join("")+":"+btoa(String.fromCharCode(...encrypted))};
const decryptKey=async(value:string|null)=>{if(!value)return null;try{const [i,c]=value.split(":");const iv=Uint8Array.from(i.match(/../g)!,x=>parseInt(x,16));return new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv},await cipherKey(),Uint8Array.from(atob(c),x=>x.charCodeAt(0))))}catch{return null}};
const newKey=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join("");
const licenseView=async(l:any)=>{if(!l)return null;const key=await decryptKey(l.key_ciphertext);return {enabled:l.enabled,expired:!!l.expires_at&&Date.parse(l.expires_at)<=Date.now(),issued_at:l.issued_at,expires_at:l.expires_at,key,legacy:!key}};
const recipientLicense=async(l:any)=>{const v=await licenseView(l);return v?{...v,key:v.enabled&&!v.expired?v.key:null}:null};
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response(null,{headers});
 if(req.method!=="POST")return j({error:"POST required"},405);
 try{
 const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false}});
 const token=req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
 if(!token)return j({error:"Login required"},401);
 const {data:{user},error:authError}=await db.auth.getUser(token);
 if(authError||!user||!user.email||!user.email_confirmed_at)return j({error:"Verified email required"},401);
 const multipart=req.headers.get("content-type")?.startsWith("multipart/form-data");
 const form=multipart?await req.formData():null;
 const body:any=form?{action:form.get("action"),email:form.get("email")}:await req.json(), action=body.action, email=user.email.toLowerCase(), admin=(user.id==="00f98ce0-e4fb-428c-b57d-815c363ec5e2" && email==="crete.morellc@gmail.com") || email===Deno.env.get("ADMIN_EMAIL")?.trim().toLowerCase();
 const check=(r:any)=>{if(r.error)throw Error("Database operation failed");return r.data};
 if(action==="admin_extra_upload"||action==="admin_extra_list"||action==="admin_extra_revoke"||action==="admin_extra_reset"||action==="admin_extra_download"){
 if(!admin)return j({error:"Administrator required"},403);
 const target=String(body.email||"").trim().toLowerCase();
 if(action==="admin_extra_upload"){
 const invite=check(await db.from("zw_da_invites").select("enabled").eq("email",target).maybeSingle());
 if(!invite?.enabled)return j({error:"Recipient must be authorized."},400);
 const file=form?.get("file");
 if(!(file instanceof File)||!file.size||file.size>20971520||! /\.(xlsx|xlsm|xlsb|xls)$/i.test(file.name))return j({error:"Select an Excel file up to 20 MB."},400);
 const filename=file.name.replace(/[^a-zA-Z0-9._ ()-]/g,"_").slice(-180);
 const id=crypto.randomUUID(),path="recipient-extras/"+id+"/"+filename;
 const uploaded=await db.storage.from("delivery-auditor").upload(path,file,{upsert:false,contentType:"application/octet-stream"});
 if(uploaded.error)return j({error:"Upload failed"},500);
 const record=await db.from("zw_da_extra_files").insert({id,email:target,filename,storage_path:path,size_bytes:file.size,created_by:user.id});
 if(record.error){await db.storage.from("delivery-auditor").remove([path]);return j({error:"Assignment failed"},500)}
 return j({ok:true,id});
 }
 if(action==="admin_extra_list")return j({files:check(await db.from("zw_da_extra_files").select("id,email,filename,size_bytes,enabled,created_at,downloaded_at").eq("email",target).order("created_at",{ascending:false}))});
 if(action==="admin_extra_download"){
 const row=check(await db.from("zw_da_extra_files").select("storage_path,filename").eq("id",body.id).eq("email",target).maybeSingle());
 if(!row)return j({error:"File not found"},404);
 const file=await db.storage.from("delivery-auditor").download(row.storage_path);
 if(file.error||!file.data)return j({error:"File unavailable"},503);
 return new Response(file.data,{headers:{...headers,"Content-Type":"application/octet-stream","Content-Disposition":'attachment; filename="'+row.filename+'"'}});
 }
 const patch=action==="admin_extra_revoke"?{enabled:false}:{downloaded_at:null,downloaded_by:null};
 const result=check(await db.from("zw_da_extra_files").update(patch).eq("id",body.id).eq("email",target).select("id").maybeSingle());
 return result?j({ok:true}):j({error:"File not found"},404);
 }
 const agreement=check(await db.from("zw_da_agreement_versions").select("version,nda,use_text,created_at").order("revision",{ascending:false}).limit(1).single());
 const {version,nda,use_text:use}=agreement;
 if(action==="admin_preview_download"){
 if(!admin)return j({error:"Administrator required"},403);
 const filename=body.asset==="workbook"?"Delivery Audit For Distribution.xlsm":body.asset==="bulletin"?"Technical Bulletin on Moisture - Revision 4.pdf":body.asset==="instructions"?"Delivery Auditor - Instructions for Use.pdf":null;
 if(!filename)return j({error:"Invalid asset"},400);
 const file=await db.storage.from("delivery-auditor").download(filename);
 if(file.error||!file.data)return j({error:"File unavailable"},503);
 return new Response(file.data,{headers:{...headers,"Content-Type":"application/octet-stream","Content-Disposition":'attachment; filename="'+filename+'"',"Access-Control-Expose-Headers":"Content-Disposition"}});
 }
 if(action==="admin_preview_status"||action==="admin_preview_sign"){
 if(!admin)return j({error:"Administrator required"},403);
 if(action==="admin_preview_status")return j({approved:true,signed:false,version,nda,use,nda_hash:await hash(nda),use_hash:await hash(use),downloads:[],preview:true});
 const name=String(body.legal_name||"").trim(),address=String(body.mailing_address||"").trim();
 if(name.length<3||name.length>200||address.length<8||address.length>1000||body.nda_accept!==true||body.use_accept!==true||body.consent!==true||body.nda_signature?.trim()!==name||body.use_signature?.trim()!==name)return j({error:"Complete all signature fields and accept both agreements."},400);
 if(body.version!==version||body.nda_hash!==await hash(nda)||body.use_hash!==await hash(use))return j({error:"Agreement version changed. Refresh and review again."},400);
 return j({ok:true,signed:true,preview:true});
 }
 if(action==="admin_agreements_get"||action==="admin_agreements_publish"||action==="admin_agreements_history"){
 if(!admin)return j({error:"Administrator required"},403);
 if(action==="admin_agreements_get")return j({version,nda,use,created_at:agreement.created_at});
 if(action==="admin_agreements_history")return j({versions:check(await db.from("zw_da_agreement_versions").select("version,nda,use_text,created_at").order("revision",{ascending:false}).limit(100))});
 if(body.expected_version!==version)return j({error:"Another revision was published. Reload before editing."},409);
 if(typeof body.nda!=="string"||typeof body.use!=="string")return j({error:"Both agreements are required"},400);
 const nextNda=body.nda.trim(), nextUse=body.use.trim();
 if(nextNda.length<20||nextUse.length<20||nextNda.length>100000||nextUse.length>100000)return j({error:"Each agreement must contain 20–100,000 characters."},400);
 if(nextNda===nda&&nextUse===use)return j({version,unchanged:true});
 const nextVersion="ZW-DA-"+new Date().toISOString().slice(0,10)+"-"+crypto.randomUUID();
 const result=await db.from("zw_da_agreement_versions").insert({version:nextVersion,nda:nextNda,use_text:nextUse,created_by:user.id,predecessor:version});
 if(result.error?.code==="23505")return j({error:"Another revision was published. Reload before editing."},409);
 check(result);return j({version:nextVersion,ok:true});
 }
 if(action==="admin_license_revoke"||action==="admin_license_replace"){
 if(!admin)return j({error:"Administrator required"},403);
 const target=String(body.email||"").trim().toLowerCase();
 const rows=check(await db.from("zw_da_licenses").select("user_id,email,key_hash").eq("email",target));
 if(rows.length!==1)return j({error:"No unique assigned license found"},404);
 const l=rows[0];
 if(action==="admin_license_revoke"){check(await db.from("zw_da_licenses").update({enabled:false}).eq("user_id",l.user_id));return j({ok:true});}
 const invited=check(await db.from("zw_da_invites").select("enabled").eq("email",target).maybeSingle());
 if(!invited?.enabled)return j({error:"Restore recipient authorization first"},403);
 const key=newKey();
 check(await db.from("zw_da_licenses").update({enabled:true,key_hash:await hash(key),key_ciphertext:await encryptKey(key),issued_at:new Date().toISOString(),expires_at:null}).eq("user_id",l.user_id).eq("key_hash",l.key_hash).select("user_id").single());
 return j({ok:true});
 }
 if(action==="admin_reset_password"){
 if(!admin)return j({error:"Administrator required"},403);
 const target=String(body.email||"").trim().toLowerCase();
 const password=body.password;
 if(typeof password!=="string"||password.length<12||new TextEncoder().encode(password).length>72)
 return j({error:"Use at least 12 characters and at most 72 UTF-8 bytes."},400);
 const invite=check(await db.from("zw_da_invites").select("enabled").eq("email",target).maybeSingle());
 if(!invite?.enabled)return j({error:"Recipient must be authorized."},403);
 if(target==="crete.morellc@gmail.com"||target===Deno.env.get("ADMIN_EMAIL")?.trim().toLowerCase())
 return j({error:"Administrator accounts cannot be reset here."},403);

 // Resolve the existing Auth account without creating an account or changing its email.
 const pageSize=100;
 for(let page=1;;page++){
 const {data,error}=await db.auth.admin.listUsers({page,perPage:pageSize});
 if(error)return j({error:"Recipient account lookup failed."},502);
 const recipient=data.users.find(account=>account.email?.toLowerCase()===target);
 if(recipient){
 if(recipient.id===user.id||recipient.id==="00f98ce0-e4fb-428c-b57d-815c363ec5e2")
 return j({error:"Administrator accounts cannot be reset here."},403);
 if(!recipient.email_confirmed_at)
 return j({error:"The recipient must verify their email before a password reset."},409);
 const updated=await db.auth.admin.updateUserById(recipient.id,{password});
 if(updated.error)return j({error:"Password reset failed. Check the project password policy and try again."},422);
 return j({ok:true});
 }
 if(data.users.length<pageSize)return j({error:"No existing account for this recipient. Assign an initial password or send an invitation."},404);
 }
 }
 if(action==="admin_list"||action==="authorize"||action==="invite"||action==="revoke"){
 if(!admin)return j({error:"Administrator required"},403);
 if(action==="admin_list"){const users=check(await db.from("zw_da_invites").select("*").order("created_at",{ascending:false}));const licenses=check(await db.from("zw_da_licenses").select("email,enabled,expires_at,issued_at,key_ciphertext"));return j({users:await Promise.all(users.map(async(u:any)=>({...u,license:await licenseView(licenses.find((l:any)=>l.email===u.email))})))});}
 const target=String(body.email||"").trim().toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target)||target.length>254)return j({error:"Enter valid email"},400);
 if(body.initial_password!==undefined){
 if(action!=="authorize"&&action!=="invite")return j({error:"Invalid password assignment action"},400);
 if(target==="crete.morellc@gmail.com"||target===Deno.env.get("ADMIN_EMAIL")?.trim().toLowerCase())
 return j({error:"Administrator accounts cannot be provisioned here."},403);
 const password=body.initial_password;
 if(typeof password!=="string"||password.length<12||new TextEncoder().encode(password).length>72)return j({error:"Initial password must contain at least 12 characters and at most 72 UTF-8 bytes."},400);
 const created=await db.auth.admin.createUser({email:target,password,email_confirm:true});
 if(created.error)return j({error:"Account creation failed. If this email already has an account, authorize without a password and use password reset."},409);
 }
 check(await db.from("zw_da_invites").upsert({email:target,enabled:action!=="revoke"}));
 if(action==="revoke"){check(await db.from("zw_da_licenses").update({enabled:false}).eq("email",target));check(await db.from("zw_da_access").update({approved:false}).eq("email",target));return j({ok:true});}
 if(action==="authorize")return j({ok:true});
 const sender="crete.morellc@gmail.com";
 const clientId=Deno.env.get("GMAIL_CLIENT_ID");
 const clientSecret=Deno.env.get("GMAIL_CLIENT_SECRET");
 const refreshToken=Deno.env.get("GMAIL_REFRESH_TOKEN");
 const emailFailure=(message:string)=>j({ok:true,email_sent:false,message:"Recipient authorized. "+message});
 if(!clientId||!clientSecret||!refreshToken)
 return emailFailure("Gmail invitation sending needs OAuth setup.");
 // The To header must contain exactly one mailbox.
 if(/[<>,:;()\[\]"\\\u0000-\u001f\u007f]/.test(target))
 return emailFailure("Enter a single email address to send an invitation.");
 try {
 const tokenResponse=await fetch("https://oauth2.googleapis.com/token",{
 method:"POST",
 body:new URLSearchParams({client_id:clientId,client_secret:clientSecret,refresh_token:refreshToken,grant_type:"refresh_token"}),
 signal:AbortSignal.timeout(10000)
 });
 const token=await tokenResponse.json().catch(()=>({}));
 if(!tokenResponse.ok||typeof token.access_token!=="string"||!token.access_token)
 return emailFailure("Gmail authorization failed. Check the OAuth credentials (Google "+tokenResponse.status+").");
 const redirect=origin+"/crete-more-controlled-documents/delivery-auditor.html";
 const result=await db.auth.admin.generateLink({type:"magiclink",email:target,options:{redirectTo:redirect}});
 const link=result.data?.properties?.action_link;
 if(result.error||!link)return emailFailure("Invitation link generation failed.");
 const bodyText=[
 "You have been invited to access the Delivery Auditor.",
 "Each user is limited to one download of each available software item. Download each file directly to the device you will use for data entry and save it in a secure location on that device.",
 "Open this private link to verify your email. If you have not set a password, you will create one before reviewing the required agreements:",
 link
 ].join("\r\n\r\n");
 const mime=[
 "From: Concrete Failure Research <"+sender+">",
 "To: <"+target+">",
 "Subject: Delivery Auditor invitation",
 "MIME-Version: 1.0",
 "Content-Type: text/plain; charset=UTF-8",
 "Content-Transfer-Encoding: base64",
 "",
 (b64(bodyText).match(/.{1,76}/g)||[]).join("\r\n")
 ].join("\r\n");
 const raw=b64(mime).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
 const sent=await fetch("https://gmail.googleapis.com/gmail/v1/users/"+encodeURIComponent(sender)+"/messages/send",{
 method:"POST",
 headers:{Authorization:"Bearer "+token.access_token,"Content-Type":"application/json"},
 body:JSON.stringify({raw}),
 signal:AbortSignal.timeout(10000)
 });
 const provider=await sent.json().catch(()=>({}));
 if(!sent.ok)return emailFailure("Gmail rejected the invitation (Google "+sent.status+").");
 if(typeof provider.id!=="string"||!provider.id)
 return emailFailure("Gmail did not return a message ID. Check Sent before retrying.");
 return j({ok:true,email_sent:true,message:"Invitation accepted by Gmail.",delivery_id:provider.id});
 }catch{
 return emailFailure("Invitation sending could not be confirmed. Check Gmail Sent before retrying.");
 }
 }
 const invite=check(await db.from("zw_da_invites").select("enabled").eq("email",email).maybeSingle());
 if(!invite?.enabled)return j({approved:false,registered:false});
 const hasPassword=check(await db.rpc("zw_da_has_login_password",{account_id:user.id}));
 if(hasPassword!==true){
 if(action==="register"||action==="status")return j({approved:true,password_required:true});
 return j({error:"Create your password before continuing."},403);
 }
 check(await db.from("zw_da_access").upsert({user_id:user.id,email,approved:true,approved_at:new Date().toISOString()},{onConflict:"user_id"}));
 let signed=check(await db.from("zw_da_signatures").select("*").eq("user_id",user.id).eq("version",version).maybeSingle());
 if(action==="status"||action==="register")return j({license:signed&&signed.email===email?await recipientLicense(check(await db.from("zw_da_licenses").select("enabled,expires_at,issued_at,key_ciphertext").eq("user_id",user.id).eq("email",email).maybeSingle())):null,extra_files:signed&&signed.email===email?check(await db.from("zw_da_extra_files").select("id,filename,size_bytes,downloaded_at").eq("email",email).eq("enabled",true).order("created_at",{ascending:false})):[],approved:true,signed:!!signed,version,nda,use,nda_hash:await hash(nda),use_hash:await hash(use),email_status:signed?.email_status,downloads:signed?check(await db.from("zw_da_downloads").select("asset").eq("user_id",user.id)):[]});
 if(action==="sign"){
 if(signed)return j({error:"Already signed"},409);
 const name=String(body.legal_name||"").trim(),address=String(body.mailing_address||"").trim();
 if(name.length<3||name.length>200)return j({error:"Enter your full legal name (3–200 characters)."},400);
 if(address.length<8||address.length>1000)return j({error:"Enter your complete physical mailing address (8–1000 characters)."},400);
 if(body.nda_accept!==true)return j({error:"Check the NDA acceptance box."},400);
 if(body.use_accept!==true)return j({error:"Check the software use agreement acceptance box."},400);
 if(typeof body.nda_signature!=="string"||body.nda_signature.trim()!==name)return j({error:"The NDA signature must exactly match your full legal name."},400);
 if(typeof body.use_signature!=="string"||body.use_signature.trim()!==name)return j({error:"The software use signature must exactly match your full legal name."},400);
 if(body.consent!==true)return j({error:"Check the electronic signature and IP logging consent box."},400);
 if(body.version!==version||body.nda_hash!==await hash(nda)||body.use_hash!==await hash(use))return j({error:"Agreement version changed. Refresh access status and review both agreements again."},400);
 const ip=req.headers.get("cf-connecting-ip")||req.headers.get("x-real-ip")||req.headers.get("x-forwarded-for")?.split(",").pop()?.trim()||null;
 signed=check(await db.from("zw_da_signatures").insert({user_id:user.id,version,legal_name:name,mailing_address:address,email,nda_text:nda,use_text:use,nda_hash:await hash(nda),use_hash:await hash(use),nda_signature:name,use_signature:name,ip_address:ip}).select("*").single());
 try{
 const proof="\n\nVersion: "+version+"\nLegal name: "+name+"\nAddress: "+address+"\nVerified email: "+email+"\nElectronic signature: "+name+"\nUTC: "+signed.signed_at+"\nObserved IP: "+(ip||"unavailable")+"\n";
 const r=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+Deno.env.get("RESEND_API_KEY"),"Content-Type":"application/json","Idempotency-Key":signed.id},body:JSON.stringify({from:Deno.env.get("FROM_EMAIL"),to:[Deno.env.get("ADMIN_EMAIL")],subject:"Delivery Auditor — executed agreements",text:"Two signed agreement records are attached.",attachments:[{filename:"NDA.txt",content:b64(nda+proof+"SHA-256: "+signed.nda_hash)},{filename:"Software-use.txt",content:b64(use+proof+"SHA-256: "+signed.use_hash)}]})});
 await db.from("zw_da_signatures").update({email_status:r.ok?"sent":"failed"}).eq("id",signed.id);
 }catch{await db.from("zw_da_signatures").update({email_status:"failed"}).eq("id",signed.id)}
 return j({ok:true,signed:true});
 }
 if(action==="license_issue"||action==="license_recover"){
 if(!signed||signed.email!==email)return j({error:"Sign both agreements first"},403);
 const old=check(await db.from("zw_da_licenses").select("enabled,expires_at,email,key_hash,key_ciphertext").eq("user_id",user.id).maybeSingle());
 if(old&&(!old.enabled||old.email!==email||(old.expires_at&&Date.parse(old.expires_at)<=Date.now())))return j({error:"License revoked or expired; contact administrator"},403);
 if(old){
 const existing=await decryptKey(old.key_ciphertext);
 if(existing)return j({key:existing});
 if(action==="license_recover"){
 const supplied=String(body.key||"").trim();
 if(!/^[a-f0-9]{64}$/.test(supplied)||await hash(supplied)!==old.key_hash)return j({error:"Existing license key does not match"},400);
 const updated=check(await db.from("zw_da_licenses").update({key_ciphertext:await encryptKey(supplied)}).eq("user_id",user.id).eq("key_hash",old.key_hash).eq("enabled",true).select("user_id").maybeSingle());
 return updated?j({key:supplied}):j({error:"License changed or revoked"},409);
 }
 if(body.replace_legacy!==true)return j({error:"Recover your existing key or explicitly replace it."},409);
 }
 if(action==="license_recover")return j({error:"No existing license"},404);
 const key=newKey(),key_hash=await hash(key),key_ciphertext=await encryptKey(key);
 if(old){const updated=check(await db.from("zw_da_licenses").update({key_hash,key_ciphertext,issued_at:new Date().toISOString()}).eq("user_id",user.id).eq("key_hash",old.key_hash).eq("enabled",true).select("user_id").maybeSingle());if(!updated)return j({error:"License changed or revoked"},409);}
 else{const inserted=await db.from("zw_da_licenses").insert({user_id:user.id,email,key_hash,key_ciphertext});if(inserted.error)return j({error:"License already issued. Refresh your account."},409);}
 return j({key});
 }
 if(action==="extra_download"){
 if(!signed||signed.email!==email)return j({error:"Sign both agreements first"},403);
 const row=check(await db.from("zw_da_extra_files").select("id,filename,storage_path,downloaded_at").eq("id",body.id).eq("email",email).eq("enabled",true).maybeSingle());
 if(!row||row.downloaded_at)return j({error:"Download unavailable or already used"},409);
 const file=await db.storage.from("delivery-auditor").download(row.storage_path);
 if(file.error||!file.data)return j({error:"File unavailable"},503);
 const claim=check(await db.from("zw_da_extra_files").update({downloaded_at:new Date().toISOString(),downloaded_by:user.id}).eq("id",row.id).eq("email",email).eq("enabled",true).is("downloaded_at",null).select("id").maybeSingle());
 if(!claim)return j({error:"Download unavailable or already used"},409);
 return new Response(file.data,{headers:{...headers,"Content-Type":"application/octet-stream","Content-Disposition":'attachment; filename="'+row.filename+'"'}});
 }
 if(action==="download"){
 if(!signed)return j({error:"Sign both agreements first"},403);
 const asset=body.asset;const filename=asset==="workbook"?"Delivery Audit For Distribution.xlsm":asset==="bulletin"?"Technical Bulletin on Moisture - Revision 4.pdf":asset==="instructions"?"Delivery Auditor - Instructions for Use.pdf":null;
 if(!filename)return j({error:"Invalid asset"},400);
 const file=await db.storage.from("delivery-auditor").download(filename);if(file.error||!file.data)return j({error:"File unavailable"},503);
 if(asset==="workbook"){
 const already=check(await db.from("zw_da_downloads").select("id").eq("user_id",user.id).eq("asset",asset).limit(1));if(already.length)return j({error:"Download already used or unavailable"},409);
 const claim=await db.from("zw_da_downloads").insert({user_id:user.id,signature_id:signed.id,asset});
 if(claim.error)return j({error:"Download already used or unavailable"},409);
 }
 return new Response(file.data,{headers:{...headers,"Content-Type":"application/octet-stream","Content-Disposition":'attachment; filename="'+filename+'"',"Access-Control-Expose-Headers":"Content-Disposition"}});
 }
 return j({error:"Unknown action"},400);
 }catch{return j({error:"Request could not be completed"},500)}
});
