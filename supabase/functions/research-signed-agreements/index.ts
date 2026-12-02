import {createClient} from "npm:@supabase/supabase-js@2.49.4";

const headers={
 "Access-Control-Allow-Origin":"https://concretedev92.github.io",
 "Access-Control-Allow-Headers":"authorization, apikey, content-type",
 "Access-Control-Allow-Methods":"POST, OPTIONS",
 "Cache-Control":"private, no-store", "X-Content-Type-Options":"nosniff",
};
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers});
const invalid=()=>reply({error:"Invalid agreement request."},400);
const uuid=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const pageSize=50;

Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response(null,{headers});
 if(req.method!=="POST")return reply({error:"POST required."},405);
 try{
  const token=req.headers.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if(!token)return reply({error:"Administrator sign-in required."},401);
  const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false}});
  const {data:{user},error}=await db.auth.getUser(token);
  if(error||!user?.email_confirmed_at)return reply({error:"Administrator sign-in required."},401);
  if(user.id!=="00f98ce0-e4fb-428c-b57d-815c363ec5e2"||user.email?.toLowerCase()!=="crete.morellc@gmail.com")
   return reply({error:"Administrator access required."},403);
  const body=await req.json().catch(()=>null);
  if(body?.kind!=="research"&&body?.kind!=="earlier")return invalid();
  const earlier=body.kind==="earlier";
  const table=earlier?"cm_secure_document_issuances":"zw_da_signatures";
  if(body.action==="list"){
   const offset=body.offset??0;
   if(!Number.isSafeInteger(offset)||offset<0||offset>1000000)return invalid();
   const fields=earlier?"id,signer_name,signer_email,recipient_name,recipient_email,acceptance_text_version,signed_at":"id,legal_name,email,version,signed_at";
   const records=await db.from(table).select(fields).not("signed_at","is",null)
    .order("signed_at",{ascending:false}).order("id",{ascending:false}).range(offset,offset+pageSize);
   if(records.error)throw Error("Lookup failed");
   return reply({records:records.data.slice(0,pageSize),next:records.data.length>pageSize?offset+pageSize:null});
  }
  if(body.action!=="read"||typeof body.id!=="string"||!uuid.test(body.id))return invalid();
  const fields=earlier?"signature_page_pdf_base64":
   "id,legal_name,email,mailing_address,version,signed_at,ip_address,nda_text,use_text,nda_signature,use_signature,nda_hash,use_hash";
  const record=await db.from(table).select(fields).eq("id",body.id).not("signed_at","is",null).maybeSingle();
  if(record.error)throw Error("Lookup failed");
  if(!record.data)return reply({error:"Signed record not found."},404);
  if(!earlier)return reply({record:record.data});
  const data=(record.data as {signature_page_pdf_base64?:string}).signature_page_pdf_base64;
  if(!data)return reply({error:"A saved PDF is unavailable for this record."},404);
  const pdf=Uint8Array.from(atob(data),v=>v.charCodeAt(0));
  return new Response(pdf,{headers:{...headers,"Content-Type":"application/pdf","Content-Disposition":'inline; filename="Earlier-signed-acceptance.pdf"'}});
 }catch{return reply({error:"Unable to load saved agreements. Try again."},503);}
});
