const U="https://ewyoaxwdrommnpqwsduh.supabase.co",K="sb_publishable_ahIDV7SsJHGwc7HeKQa_8Q_fmrIEuf4",BASE="https://ewyoaxwdrommnpqwsduh.supabase.co/functions/v1/secure-tech-bulletin",$=x=>document.getElementById(x);
let tok=sessionStorage.getItem('tb1_admin_token')||'';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function call(body){const r=await fetch(BASE,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+tok},body:JSON.stringify(body)});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error||'Request failed');return d}
async function signin(){const r=await fetch(U+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:K,'content-type':'application/json'},body:JSON.stringify({email:$('ae').value.trim(),password:$('ap').value})});const d=await r.json();if(!r.ok)throw Error(d.error_description||d.msg||'Sign in failed');tok=d.access_token;sessionStorage.setItem('tb1_admin_token',tok);await enter()}
async function enter(){if(!tok)return;$('login').hidden=true;$('app').hidden=false;await Promise.all([load(),daLoad(),agLoad(),loadApplications()])}
async function load(){try{const d=await call({action:'admin_list'});$('list').innerHTML=(d.items||[]).map(x=>'<div class="row"><b>'+esc(x.copy_id)+'</b> - '+esc(x.recipient_name)+' &lt;'+esc(x.recipient_email)+'&gt;<div class="small">Issued '+new Date(x.issued_at).toLocaleString()+' | Signed: '+(x.signed_at?'yes':'no')+' | Opens '+x.open_count+'/'+x.max_opens+' | <span class="status '+(x.revoked_at||x.open_count>=x.max_opens?'bad':'good')+'">'+(x.revoked_at?'REVOKED':x.open_count>=x.max_opens?'LOCKED':'ACTIVE')+'</span></div></div>').join('')||'No controlled copies issued yet.'}catch(e){$('list').textContent=e.message}}
$('li').onclick=()=>signin().catch(e=>$('lm').textContent=e.message);
$('out').onclick=()=>{sessionStorage.removeItem('tb1_admin_token');tok='';location.reload()};
$('issue').onclick=async()=>{try{$('issue').disabled=true;const d=await call({action:'admin_create',recipient_name:$('rn').value.trim(),recipient_email:$('re').value.trim()});const gh=new URL('./',location.href);gh.searchParams.set('t',new URL(d.link).searchParams.get('t'));$('result').innerHTML='<p><b>Secure recipient link</b></p><code id="secureLink">'+esc(gh.href)+'</code><button id="cp" class="btn">Copy Link</button> <span class="small">Copy ID: '+esc(d.copy_id)+'</span>';setTimeout(()=>{$('cp').onclick=async()=>{await navigator.clipboard.writeText(gh.href);$('cp').textContent='Copied'}},0);$('rn').value='';$('re').value='';await load()}catch(e){$('result').textContent=e.message}finally{$('issue').disabled=false}};


async function daCall(body){const r=await fetch(U+'/functions/v1/delivery-auditor',{method:'POST',headers:{apikey:K,'content-type':'application/json',authorization:'Bearer '+tok},body:JSON.stringify(body)});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error||'Request failed');return d}
async function daLoad(){const root=$('da_list');root.replaceChildren();try{const d=await daCall({action:'admin_list'});$('da_authorize').hidden=false;const users=d.users||[];if(!users.length){root.textContent='No authorized recipients yet.';return}for(const u of users){const row=document.createElement('div');row.className='recipient-card';const label=document.createElement('p');label.className='recipient-email';label.textContent=u.email+' — '+(u.enabled?'AUTHORIZED':'REVOKED');const date=document.createElement('small');date.textContent='Added: '+new Date(u.created_at).toLocaleString();const b=document.createElement('button');b.className='btn secondary';b.textContent=u.enabled?'Remove authorization':'Restore authorization';b.onclick=async()=>{if(u.enabled&&!confirm('Remove access for '+u.email+'? Previously downloaded files are not affected.'))return;b.disabled=true;try{await daCall({action:u.enabled?'revoke':'authorize',email:u.email});$('da_msg').textContent=u.enabled?'Authorization removed.':'Authorization restored.';await daLoad()}catch(e){$('da_msg').textContent=e.message}finally{b.disabled=false}};const send=document.createElement('button');send.className='btn';send.textContent='Send invitation';send.disabled=!u.enabled;send.onclick=async()=>{send.disabled=true;try{const x=await daCall({action:'invite',email:u.email});$('da_msg').textContent=x.message||(x.email_sent?'Invitation sent.':'Email delivery failed; authorization remains active.')}catch(e){$('da_msg').textContent=e.message}finally{send.disabled=false}};const actions=document.createElement('div');actions.className='recipient-actions';const reset=document.createElement('button');reset.className='btn secondary';reset.textContent='Reset password';reset.disabled=!u.enabled;reset.onclick=()=>openRecipientReset(u.email);actions.append(b,send,reset);row.append(label,date,actions);renderRecipientLicense(u,row);const extras=document.createElement('details'),summary=document.createElement('summary'),pane=document.createElement('div');extras.className='recipient-extras';summary.textContent='Additional Excel downloads';extras.append(summary,pane);extras.addEventListener('toggle',()=>{if(extras.open)extraPanel(u,pane)});row.append(extras);root.append(row)}}catch(e){$('da_authorize').hidden=true;root.textContent=e.message+' — sign out and sign in again if your session has expired.'}}
$('da_refresh').onclick=daLoad;
function confirmedPassword(password, confirmation, required=false) {
  if (password !== confirmation) throw Error('The passwords must match.');
  if (!password && !required) return undefined;
  if (password.length < 12 || new TextEncoder().encode(password).length > 72) {
    throw Error('Use at least 12 characters and at most 72 UTF-8 bytes.');
  }
  return password;
}

$('da_authorize').onsubmit=async event=>{
  event.preventDefault();
  const button=$('da_add'), feedback=$('da_msg');
  if (button.disabled) return;
  button.disabled=true;
  feedback.textContent='';
  try {
    const result=await participationCall({action:'invite',email:$('da_email').value.trim()});
    feedback.textContent=result.email_sent?'Recipient authorized and setup email sent.':'Recipient authorized. Email delivery failed. Resubmit the address to try again.';
    event.target.reset();
    await daLoad();
  } catch(error) {
    feedback.textContent=error.message;
  } finally {
    button.disabled=false;
  }
};

let resetRecipient='';
function openRecipientReset(email) {
  resetRecipient=email;
  $('da_reset_recipient').textContent=email;
  $('da_reset_msg').textContent='';
  $('da_reset').showModal();
  $('da_reset_password').focus();
}

$('da_reset_cancel').onclick=()=>$('da_reset').close();
$('da_reset').addEventListener('cancel', event=>{
  if ($('da_reset_submit').disabled) event.preventDefault();
});
$('da_reset').addEventListener('close', ()=>{
  $('da_reset_form').reset();
  resetRecipient='';
});
$('da_reset_form').onsubmit=async event=>{
  event.preventDefault();
  const button=$('da_reset_submit'), cancel=$('da_reset_cancel');
  if (!resetRecipient || button.disabled) return;
  button.disabled=cancel.disabled=true;
  $('da_reset_msg').textContent='';
  try {
    const password=confirmedPassword($('da_reset_password').value, $('da_reset_confirm').value, true);
    const email=resetRecipient;
    await daCall({action:'admin_reset_password',email,password});
    $('da_reset').close();
    $('da_msg').textContent='Password reset for '+email+'.';
  } catch(error) {
    $('da_reset_msg').textContent=error.message;
  } finally {
    $('da_reset_password').value='';
    $('da_reset_confirm').value='';
    button.disabled=cancel.disabled=false;
  }
};
let agVersion="";
async function agLoad(){const save=$('ag_save');save.disabled=true;try{const d=await daCall({action:'admin_agreements_get'});agVersion=d.version;$('ag_version').textContent='Current version: '+d.version+' | Published '+new Date(d.created_at).toLocaleString();$('ag_nda').value=d.nda;$('ag_use').value=d.use;$('agreementEditor').hidden=false;save.disabled=false;const h=await daCall({action:'admin_agreements_history'});const root=$('ag_history');root.replaceChildren();for(const v of h.versions){const detail=document.createElement('details'),title=document.createElement('summary'),n=document.createElement('pre'),u=document.createElement('pre');title.textContent=v.version+' — '+new Date(v.created_at).toLocaleString();n.textContent='NDA\n'+v.nda;u.textContent='Software usage agreement\n'+v.use_text;n.style.whiteSpace=u.style.whiteSpace='pre-wrap';detail.append(title,n,u);root.append(detail)}}catch(e){$('ag_msg').textContent=e.message;if(!agVersion)$('agreementEditor').hidden=true}}
$('ag_reload').onclick=()=>{if(confirm('Reload current agreements and discard unsaved edits?'))agLoad()};
$('ag_save').onclick=async()=>{if(!confirm('Publish these agreement texts as a new version? Recipients will need to sign the revised agreements before further protected access. Prior signed records and download limits are preserved.'))return;const b=$('ag_save');b.disabled=true;try{const d=await daCall({action:'admin_agreements_publish',expected_version:agVersion,nda:$('ag_nda').value,use:$('ag_use').value});await agLoad();$('ag_msg').textContent=d.unchanged?'No changes to publish.':'Published successfully: '+d.version}catch(e){$('ag_msg').textContent=e.message}finally{b.disabled=false}};
$('preview_bulletin').onclick=async()=>{const b=$('preview_bulletin');b.disabled=true;try{const d=await call({action:'admin_preview_document'});const root=$('preview_doc');root.replaceChildren();const frame=document.createElement('iframe');frame.title='Controlled technical bulletin preview';frame.setAttribute('sandbox','');frame.style.width='100%';frame.style.height='75vh';frame.srcdoc='<!doctype html><meta charset="utf-8"><style>body{font:16px system-ui;padding:24px;line-height:1.6}table{border-collapse:collapse;width:100%}td,th{border:1px solid #aaa;padding:8px}.notice{border:1px solid #999;padding:12px}.eq{background:#eee;padding:8px}</style><p>ADMINISTRATOR PREVIEW — NO RECIPIENT OPEN CONSUMED</p>'+d.html;root.append(frame);root.hidden=false;$('preview_msg').textContent='Document loaded from the protected viewer service.'}catch(e){$('preview_msg').textContent=e.message}finally{b.disabled=false}};
async function extraPanel(u,pane){pane.replaceChildren();const note=document.createElement('p');note.textContent='Each assigned file is private to this recipient and may be downloaded once. Maximum 20 MB per file.';const file=document.createElement('input');file.type='file';file.accept='.xlsx,.xlsm,.xlsb,.xls';file.disabled=!u.enabled;const add=document.createElement('button');add.className='btn';add.textContent='Assign spreadsheet';add.disabled=!u.enabled;const status=document.createElement('p');status.setAttribute('role','status');const list=document.createElement('div');pane.append(note,file,add,status,list);add.onclick=async()=>{if(!file.files[0]){status.textContent='Choose an Excel file first.';return}if(file.files[0].size>20971520){status.textContent='Maximum file size is 20 MB.';return}if(!confirm('Assign '+file.files[0].name+' exclusively to '+u.email+'?'))return;add.disabled=true;try{const data=new FormData();data.append('action','admin_extra_upload');data.append('email',u.email);data.append('file',file.files[0]);const r=await fetch(U+'/functions/v1/delivery-auditor',{method:'POST',headers:{apikey:K,authorization:'Bearer '+tok},body:data});const d=await r.json();if(!r.ok)throw Error(d.error||'Upload failed');file.value='';status.textContent='Spreadsheet assigned.';await loadExtras()}catch(e){status.textContent=e.message}finally{add.disabled=!u.enabled}};async function loadExtras(){list.replaceChildren();try{const d=await daCall({action:'admin_extra_list',email:u.email});for(const x of d.files){const row=document.createElement('div'),label=document.createElement('p');label.textContent=x.filename+' — '+(!x.enabled?'Revoked':x.downloaded_at?'Downloaded '+new Date(x.downloaded_at).toLocaleString():'Available');row.append(label);for(const [action,title] of [['admin_extra_download','Test download'],['admin_extra_reset','Restore download allowance'],['admin_extra_revoke','Revoke file']]){const b=document.createElement('button');b.className='btn secondary';b.textContent=title;b.disabled=action==='admin_extra_reset'?(!x.enabled||!x.downloaded_at):action==='admin_extra_revoke'?!x.enabled:false;b.onclick=async()=>{if(action!=='admin_extra_download'&&!confirm(title+' for '+x.filename+'?'))return;b.disabled=true;try{if(action==='admin_extra_download'){const r=await fetch(U+'/functions/v1/delivery-auditor',{method:'POST',headers:{apikey:K,'content-type':'application/json',authorization:'Bearer '+tok},body:JSON.stringify({action,email:u.email,id:x.id})});if(!r.ok)throw Error((await r.json()).error||'Download failed');const link=document.createElement('a');link.href=URL.createObjectURL(await r.blob());link.download=x.filename;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);b.disabled=false}else{await daCall({action,email:u.email,id:x.id});await loadExtras()}status.textContent='Operation completed.'}catch(e){status.textContent=e.message;b.disabled=false}};row.append(b)}list.append(row)}if(!d.files.length)list.textContent='No additional spreadsheets assigned.'}catch(e){status.textContent=e.message}}await loadExtras()}
function renderRecipientLicense(u,row){const l=u.license,box=document.createElement('div'),p=document.createElement('p');box.className='recipient-license';p.className='recipient-license-status';p.textContent='Workbook license: '+(!l?'Not issued':!l.enabled?'REVOKED':l.expired?'EXPIRED':'ACTIVE');box.append(p);if(l){const key=document.createElement('code');key.style.overflowWrap='anywhere';key.textContent=l.key||'Existing license number unavailable for display. The original key can be recovered by the recipient, or you can issue a replacement below.';box.append(key);const controls=document.createElement('div');controls.className='recipient-actions';box.append(controls);if(l.key){const c=document.createElement('button');c.className='btn secondary';c.textContent='Copy license';c.onclick=async()=>{await navigator.clipboard.writeText(l.key);c.textContent='Copied'};controls.append(c)}for(const [action,title] of [['admin_license_revoke','Revoke license'],['admin_license_replace','Issue replacement license']]){const b=document.createElement('button');b.className='btn secondary';b.textContent=title;b.disabled=action==='admin_license_revoke'?!l.enabled:!u.enabled;b.onclick=async()=>{if(!confirm(title+' for '+u.email+'? The previous key will no longer unlock the spreadsheet.'))return;b.disabled=true;try{await daCall({action,email:u.email});$('da_msg').textContent=title+' completed.';await daLoad()}catch(e){$('da_msg').textContent=e.message;b.disabled=false}};controls.append(b)}}row.append(box)}
if(tok)enter().catch(e=>{$('lm').textContent=e.message;$('login').hidden=false;$('app').hidden=true});
async function participationCall(body){
 const response=await fetch(U+'/functions/v1/research-participation',{method:'POST',
  headers:{apikey:K,Authorization:'Bearer '+tok,'Content-Type':'application/json'},body:JSON.stringify(body)});
 const data=await response.json();
 if(!response.ok)throw Error(data.error||'Unable to load project applications.');
 return data;
}
async function loadApplications(){
 const list=$('participationList'),feedback=$('participationStatus');
 list.replaceChildren();
 try{
  const {applications}=await participationCall({action:'list'});
  if(!applications.length){list.textContent='No project applications.';return;}
  const params=new URLSearchParams(location.search);
  for(const a of applications){
   const row=document.createElement('section');row.className='row';
   const label=document.createElement('h3');label.textContent=a.email+' · '+a.status;
   const description=document.createElement('p');description.textContent=a.description;
   description.style.whiteSpace='pre-wrap';
   row.append(label,description);
   if(a.id===params.get('application')){
    row.style.border='2px solid #751e37';
    requestAnimationFrame(()=>row.scrollIntoView({block:'center'}));
   }
   const decisions=a.status==='pending'?['approved','denied']:a.decision_notified_at?[]:[a.status];
   for(const decision of decisions){
    const b=document.createElement('button');
    b.type='button';b.textContent=a.status!=='pending'?'Retry decision email':decision==='approved'?'Approve':'Deny';
    if(a.id===params.get('application')&&decision===params.get('decision'))b.classList.add('btn');
    b.onclick=async()=>{
     if(a.status==='pending'&&!confirm((decision==='approved'?'Approve':'Deny')+' the project application for '+a.email+'?'))return;
     for(const button of row.querySelectorAll('button'))button.disabled=true;
     try{
      const result=await participationCall({action:'decide',id:a.id,status:decision});
      feedback.textContent=result.email_sent?'Decision saved and email sent.':'Decision saved. Retry the email below.';
      await loadApplications();await daLoad();
     }catch(error){feedback.textContent=error.message;for(const button of row.querySelectorAll('button'))button.disabled=false;}
    };
    row.append(b);
   }
   list.append(row);
  }
 }catch(error){feedback.textContent=error.message;}
}
$('participationRefresh').onclick=()=>void loadApplications();
