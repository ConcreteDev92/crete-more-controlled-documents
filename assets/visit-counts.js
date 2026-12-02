const page=document.currentScript.dataset.page;
const key='research-visitor-id';
const uuid=/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;

function recordVisit(){
 try{
  let visitor=localStorage.getItem(key);
  if(!uuid.test(visitor??'')){
   visitor=crypto.randomUUID();
   localStorage.setItem(key,visitor);
  }
  void fetch('https://ewyoaxwdrommnpqwsduh.supabase.co/functions/v1/research-visitor-counts',{
   method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},
   body:JSON.stringify({visitor,page}),keepalive:true,credentials:'omit',referrerPolicy:'no-referrer',
  }).catch(()=>{});
 }catch{}
}

if(document.prerendering)document.addEventListener('prerenderingchange',recordVisit,{once:true});
else recordVisit();
