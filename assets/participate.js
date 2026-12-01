import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const url='https://ewyoaxwdrommnpqwsduh.supabase.co';
const key='sb_publishable_ahIDV7SsJHGwc7HeKQa_8Q_fmrIEuf4';
const client=createClient(url,key);
const get=id=>document.getElementById(id);
const notice=message=>{get('feedback').textContent=message};
const marker='crete-research-application-email';
let state;
async function action(name,fields={}){
 const {data:{session}}=await client.auth.getSession();
 if(!session)throw Error('Sign in after verifying your email.');
 const response=await fetch(url+'/functions/v1/research-participation',{
  method:'POST',headers:{apikey:key,Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},
  body:JSON.stringify({action:name,...fields})
 });
 const data=await response.json();
 if(!response.ok)throw Error(data.error||'Unable to complete the request.');
 return data;
}
async function refresh(){
 const {data:{session}}=await client.auth.getSession();
 get('account').hidden=!!session;
 get('identity').hidden=!session;
 for(const panel of ['agreements','project','outcome'])get(panel).hidden=true;
 if(!session)return;
 get('email').textContent='Signed in as '+session.user.email;
 state=await action('status');
 if(!state.signed){get('nda').textContent=state.nda;get('use').textContent=state.use;get('agreements').hidden=false;return;}
 if(!state.application){get('project').hidden=false;return;}
 get('outcome').hidden=false;
 const {status,notified}=state.application;
 get('decision').textContent={pending:'Application received',approved:'Project approved',denied:'Application decision'}[status];
 get('next').textContent={pending:'Your project is awaiting review. We will email you when a decision has been made.',
  approved:'Sign in to the Delivery Auditor using the email and password you created.',
  denied:'Unfortunately, we are not accepting new projects at this time.'}[status];
 get('retry').hidden=status!=='pending'||notified;
}
function onSubmit(id,handler){
 get(id).onsubmit=async event=>{
  event.preventDefault();
  const form=event.currentTarget,button=form.querySelector('button');
  if(button.disabled)return;
  button.disabled=true;notice('');
  try{await handler(new FormData(form));}catch(error){notice(error.message);}
  finally{button.disabled=false;}
 };
}
onSubmit('register',async form=>{
 const email=form.get('email').trim().toLowerCase(),password=form.get('password');
 if(password!==form.get('confirmation'))throw Error('Passwords must match.');
 if(new TextEncoder().encode(password).length>72)throw Error('Use a password of no more than 72 UTF-8 bytes.');
 localStorage.setItem(marker,email);
 const {data,error}=await client.auth.signUp({email,password,options:{emailRedirectTo:new URL('delivery-auditor.html',location.href).href}});
 if(error){localStorage.removeItem(marker);throw error;}
 if(data.session){await refresh();return;}
 notice('Check your email for the verification link. After verifying, return here and sign in to complete the agreements.');
});
onSubmit('signin',async form=>{
 const {error}=await client.auth.signInWithPassword({email:form.get('email').trim(),password:form.get('password')});
 if(error)throw error;
 await refresh();
});
onSubmit('sign',async form=>{
 const values=Object.fromEntries(form);
 for(const field of ['nda_accept','use_accept','consent'])values[field]=form.has(field);
 await action('sign',{...values,version:state.version,nda_hash:state.nda_hash,use_hash:state.use_hash});
 await refresh();
});
async function submit(description){
 const result=await action('submit',{description});
 notice(result.email_sent?'Your project description and agreements were sent for review.':'Your application is saved. The email notification can be retried.');
 await refresh();
}
onSubmit('submit',form=>submit(form.get('description')));
get('retry').onclick=async()=>{
 get('retry').disabled=true;
 try{await submit('');}catch(error){notice(error.message);}finally{get('retry').disabled=false;}
};
get('logout').onclick=async()=>{await client.auth.signOut();notice('');await refresh();};
refresh().catch(error=>notice(error.message));
