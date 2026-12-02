import {createClient} from "npm:@supabase/supabase-js@2.49.4";

const origin="https://concretedev92.github.io";
const headers={
 "Access-Control-Allow-Origin":origin,
 "Access-Control-Allow-Headers":"authorization, apikey, content-type",
 "Access-Control-Allow-Methods":"GET, POST, OPTIONS",
 "Cache-Control":"private, no-store",
};
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers});
const uuid=/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;

Deno.serve(async request=>{
 if(request.method==="OPTIONS")return new Response(null,{headers});
 try{
  const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false}});
  if(request.method==="POST"){
   if(request.headers.get("origin")!==origin)return reply({error:"Invalid origin."},403);
   const agent=request.headers.get("user-agent")??"";
   if(!agent||/bot\b|crawler|spider|facebookexternalhit|discordbot|slackbot|preview/i.test(agent))
    return new Response(null,{status:204,headers});
   const raw=await request.text();
   if(raw.length>180)return reply({error:"Invalid visit."},400);
   const body=JSON.parse(raw);
   if(typeof body?.visitor!=="string"||!uuid.test(body.visitor)||!["landing","participate"].includes(body.page))
    return reply({error:"Invalid visit."},400);
   const {error}=await db.rpc("zw_record_research_visit",{p_visitor:body.visitor,p_page:body.page});
   if(error)return reply({error:"Visit could not be recorded."},503);
   return new Response(null,{status:204,headers});
  }
  if(request.method!=="GET")return reply({error:"Method unavailable."},405);
  const token=request.headers.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if(!token)return reply({error:"Administrator sign-in required."},401);
  const {data:{user},error}=await db.auth.getUser(token);
  if(error||!user?.email_confirmed_at)return reply({error:"Administrator sign-in required."},401);
  if(user.id!=="00f98ce0-e4fb-428c-b57d-815c363ec5e2"||user.email?.toLowerCase()!=="crete.morellc@gmail.com")
   return reply({error:"Administrator access required."},403);
  const summary=await db.rpc("zw_research_visit_summary");
  if(summary.error)return reply({error:"Visitor counts are temporarily unavailable."},503);
  return reply(summary.data);
 }catch(error){
  return error instanceof SyntaxError?reply({error:"Invalid request."},400):reply({error:"Visitor counts are temporarily unavailable."},503);
 }
});
