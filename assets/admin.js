const U="https://ewyoaxwdrommnpqwsduh.supabase.co",K="sb_publishable_ahIDV7SsJHGwc7HeKQa_8Q_fmrIEuf4",$=x=>document.getElementById(x);
let tok=sessionStorage.getItem('tb1_admin_token')||'';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function signin(){const r=await fetch(U+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:K,'content-type':'application/json'},body:JSON.stringify({email:$('ae').value.trim(),password:$('ap').value})});const d=await r.json();if(!r.ok)throw Error(d.error_description||d.msg||'Sign in failed');tok=d.access_token;await enter();if(tok)sessionStorage.setItem('tb1_admin_token',tok)}
async function enter(){
 if(!tok)return;
 const response=await fetch(U+'/auth/v1/user',{headers:{apikey:K,Authorization:'Bearer '+tok}});
 const user=response.ok?await response.json():null;
 if(user?.id!=='00f98ce0-e4fb-428c-b57d-815c363ec5e2'||user.email?.toLowerCase()!=='crete.morellc@gmail.com'||!user.email_confirmed_at){
  sessionStorage.removeItem('tb1_admin_token');
  tok='';
  location.replace('delivery-auditor.html#sign-in');
  return;
 }
 $('login').hidden=true;
 $('app').hidden=false;
 await Promise.all([daLoad(),agLoad(),loadApplications(),loadSignedRecords(true),loadVisitorCounts()]);
}
$('li').onclick=()=>signin().catch(e=>$('lm').textContent=e.message);
$('out').onclick=()=>{sessionStorage.removeItem('tb1_admin_token');tok='';location.reload()};


async function daCall(body){const r=await fetch(U+'/functions/v1/delivery-auditor',{method:'POST',headers:{apikey:K,'content-type':'application/json',authorization:'Bearer '+tok},body:JSON.stringify(body)});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error||'Request failed');return d}
async function daLoad(){
 const root=$('da_list');
 root.replaceChildren();
 try{
  const {users=[]}=await daCall({action:'admin_list'});
  if(!users.length){root.textContent='No participants yet.';return;}
  for(const user of users){
   const row=document.createElement('section');
   row.className='recipient-card';
   const label=document.createElement('h3');
   label.className='recipient-email';
   label.textContent=user.email;
   const date=document.createElement('p');
   date.textContent=(user.enabled?'Active participant':'Inactive participant')+' · Added '+new Date(user.created_at).toLocaleDateString();
   const reset=document.createElement('button');
   reset.className='btn secondary';
   reset.textContent='Reset password';
   reset.disabled=!user.enabled;
   reset.onclick=()=>openRecipientReset(user.email);
   const remove=document.createElement('button');
   remove.className='btn secondary';
   remove.textContent='Remove account';
   remove.onclick=async()=>{
    if(!confirm('Remove '+user.email+' from Supabase? This ends their current access. They can register again with the same email through a new invitation.'))return;
    remove.disabled=true;
    const message=$('da_msg');
    try{
     await daCall({action:'admin_remove_account',email:user.email});
     await daLoad();
     message.textContent='Account removed for '+user.email+'.';
    }catch(error){
     message.textContent=error.message;
     remove.disabled=false;
    }
   };
   row.append(label,date,reset,remove);
   renderRecipientLicense(user,row);
   const extras=document.createElement('details'),summary=document.createElement('summary'),pane=document.createElement('div');
   extras.className='recipient-extras';
   summary.textContent='Additional documents';
   extras.append(summary,pane);
   extras.addEventListener('toggle',()=>{if(extras.open)extraPanel(user,pane);});
   row.append(extras);
   root.append(row);
  }
 }catch(error){root.textContent=error.message;}
}
$('da_refresh').onclick=daLoad;
function confirmedPassword(password, confirmation, required=false) {
  if (password !== confirmation) throw Error('The passwords must match.');
  if (!password && !required) return undefined;
  if (password.length < 12 || new TextEncoder().encode(password).length > 72) {
    throw Error('Use at least 12 characters and at most 72 UTF-8 bytes.');
  }
  return password;
}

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
async function extraPanel(u,pane){pane.replaceChildren();const note=document.createElement('p');note.textContent='Each assigned file is private to this recipient and may be downloaded once. Maximum 20 MB per file.';const file=document.createElement('input');file.type='file';file.accept='.xlsx,.xlsm,.xlsb,.xls';file.disabled=!u.enabled;const add=document.createElement('button');add.className='btn';add.textContent='Assign spreadsheet';add.disabled=!u.enabled;const status=document.createElement('p');status.setAttribute('role','status');const list=document.createElement('div');pane.append(note,file,add,status,list);add.onclick=async()=>{if(!file.files[0]){status.textContent='Choose an Excel file first.';return}if(file.files[0].size>20971520){status.textContent='Maximum file size is 20 MB.';return}if(!confirm('Assign '+file.files[0].name+' exclusively to '+u.email+'?'))return;add.disabled=true;try{const data=new FormData();data.append('action','admin_extra_upload');data.append('email',u.email);data.append('file',file.files[0]);const r=await fetch(U+'/functions/v1/delivery-auditor',{method:'POST',headers:{apikey:K,authorization:'Bearer '+tok},body:data});const d=await r.json();if(!r.ok)throw Error(d.error||'Upload failed');file.value='';status.textContent='Spreadsheet assigned.';await loadExtras()}catch(e){status.textContent=e.message}finally{add.disabled=!u.enabled}};async function loadExtras(){list.replaceChildren();try{const d=await daCall({action:'admin_extra_list',email:u.email});for(const x of d.files){const row=document.createElement('div'),label=document.createElement('p');label.textContent=x.filename+' — '+(!x.enabled?'Revoked':x.downloaded_at?'Downloaded '+new Date(x.downloaded_at).toLocaleString():'Available');row.append(label);for(const [action,title] of [['admin_extra_download','Test download'],['admin_extra_reset','Restore download allowance'],['admin_extra_revoke','Revoke file']]){const b=document.createElement('button');b.className='btn secondary';b.textContent=title;b.disabled=action==='admin_extra_reset'?(!x.enabled||!x.downloaded_at):action==='admin_extra_revoke'?!x.enabled:false;b.onclick=async()=>{if(action!=='admin_extra_download'&&!confirm(title+' for '+x.filename+'?'))return;b.disabled=true;try{if(action==='admin_extra_download'){const r=await fetch(U+'/functions/v1/delivery-auditor',{method:'POST',headers:{apikey:K,'content-type':'application/json',authorization:'Bearer '+tok},body:JSON.stringify({action,email:u.email,id:x.id})});if(!r.ok)throw Error((await r.json()).error||'Download failed');const link=document.createElement('a');link.href=URL.createObjectURL(await r.blob());link.download=x.filename;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);b.disabled=false}else{await daCall({action,email:u.email,id:x.id});await loadExtras()}status.textContent='Operation completed.'}catch(e){status.textContent=e.message;b.disabled=false}};row.append(b)}list.append(row)}if(!d.files.length)list.textContent='No additional spreadsheets assigned.'}catch(e){status.textContent=e.message}}await loadExtras()}
function renderRecipientLicense(u,row){const l=u.license,box=document.createElement('div'),p=document.createElement('p');box.className='recipient-license';p.className='recipient-license-status';p.textContent='Workbook license: '+(!l?'Not issued':!l.enabled?'REVOKED':l.expired?'EXPIRED':'ACTIVE');box.append(p);if(l){const key=document.createElement('code');key.style.overflowWrap='anywhere';key.textContent=l.key||'Existing license number unavailable for display. The original key can be recovered by the recipient, or you can issue a replacement below.';box.append(key);const controls=document.createElement('div');controls.className='recipient-actions';box.append(controls);if(l.key){const c=document.createElement('button');c.className='btn secondary';c.textContent='Copy license';c.onclick=async()=>{await navigator.clipboard.writeText(l.key);c.textContent='Copied'};controls.append(c)}for(const [action,title] of [['admin_license_revoke','Revoke license'],['admin_license_replace','Issue replacement license']]){const b=document.createElement('button');b.className='btn secondary';b.textContent=title;b.disabled=action==='admin_license_revoke'?!l.enabled:!u.enabled;b.onclick=async()=>{if(!confirm(title+' for '+u.email+'? The previous key will no longer unlock the spreadsheet.'))return;b.disabled=true;try{await daCall({action,email:u.email});$('da_msg').textContent=title+' completed.';await daLoad()}catch(e){$('da_msg').textContent=e.message;b.disabled=false}};controls.append(b)}}row.append(box)}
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

const signedRecords=$('signed-record-list');
const signedStatus=$('signed-record-status');
const signedKind=$('signed-record-kind');
const signedMore=$('more-signed-records');
let signedOffset=0,signedRequest=0;

async function signedAgreementRequest(action,kind,fields={}){
 const response=await fetch(U+'/functions/v1/research-signed-agreements',{
  method:'POST',headers:{apikey:K,Authorization:'Bearer '+tok,'Content-Type':'application/json'},
  body:JSON.stringify({action,kind,...fields}),
 });
 if(!response.ok){const data=await response.json().catch(()=>({}));throw Error(data.error||'Unable to open the signed record.');}
 return response;
}
function showSignedAgreement(tab, record, type){
 const doc=tab.document;
 doc.title=(type==='nda'?'Signed NDA':'Signed software use agreement')+' — '+record.legal_name;
 doc.head.insertAdjacentHTML('beforeend',`<style>
 body{font:16px/1.55 system-ui,sans-serif;max-width:850px;margin:2rem auto;padding:0 1rem;color:#181818}
 h1,h2{line-height:1.2}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}dt{font-weight:700}
 dd{margin:0 0 .6rem;white-space:pre-wrap;overflow-wrap:anywhere}button{font:inherit;padding:.55rem}
 @media print{button{display:none}body{margin:0;max-width:none}}
 </style>`);
 const add=(tag,value,parent=doc.body)=>{
  const el=doc.createElement(tag);el.textContent=value;parent.append(el);return el;
 };
 doc.body.replaceChildren();
 add('button','Print / Save as PDF').onclick=()=>tab.print();
 add('h1',type==='nda'?'Signed nondisclosure agreement':'Signed software use agreement');
 const details=add('dl','');
 for(const [label,value] of [
  ['Legal name',record.legal_name],['Verified email',record.email],['Mailing address',record.mailing_address],
  ['Agreement version',record.version],['Signed at (UTC)',record.signed_at],
  ['Electronic signature',record[type+'_signature']],['Recorded IP address',record.ip_address],['SHA-256 of agreement text',record[type+'_hash']],
 ]){
  add('dt',label,details);add('dd',value||'—',details);
 }
 add('h2','Agreement as signed');
 add('pre',record[type+'_text']||'');
}
async function openSignedRecord(kind,id,type){
 const tab=window.open('','_blank');
 if(!tab){signedStatus.textContent='Allow pop-ups to open the signed agreement.';return;}
 tab.opener=null;
 try{
  const response=await signedAgreementRequest('read',kind,{id});
  if(tab.closed)return;
  if(kind==='earlier'){
   const pdf=URL.createObjectURL(await response.blob());
   tab.location.href=pdf;
   setTimeout(()=>URL.revokeObjectURL(pdf),60000);
  }else showSignedAgreement(tab,(await response.json()).record,type);
 }catch(error){tab.close();signedStatus.textContent=error.message;}
}
async function loadSignedRecords(reset=false){
 if(reset){signedRecords.replaceChildren();signedOffset=0;}
 const sequence=++signedRequest,kind=signedKind.value;
 signedMore.disabled=true;
 signedStatus.textContent='Loading signed agreements…';
 try{
  const response=await signedAgreementRequest('list',kind,{offset:signedOffset});
  const {records,next}=await response.json();
  if(sequence!==signedRequest)return;
  for(const record of records){
   const row=document.createElement('section');row.className='row';
   const title=document.createElement('h3');
   title.textContent=kind==='research'?record.legal_name:record.signer_name||record.recipient_name;
   const details=document.createElement('p');
   const email=kind==='research'?record.email:record.signer_email||record.recipient_email;
   const version=kind==='research'?record.version:record.acceptance_text_version;
   details.textContent=email+' · '+version+' · '+new Date(record.signed_at).toLocaleString();
   row.append(title,details);
   const choices=kind==='research'?[['nda','View signed NDA'],['use','View signed software use agreement']]:[['','Open saved PDF']];
   for(const [type,label] of choices){
    const button=document.createElement('button');
    button.type='button';button.className='btn secondary';button.textContent=label;
    button.onclick=()=>void openSignedRecord(kind,record.id,type);
    row.append(button);
   }
   signedRecords.append(row);
  }
  signedStatus.textContent=signedRecords.childElementCount?'':'No signed records available.';
  signedOffset=next;signedMore.hidden=next===null;
 }catch(error){if(sequence===signedRequest)signedStatus.textContent=error.message;}
 finally{if(sequence===signedRequest)signedMore.disabled=false;}
}
signedKind.onchange=()=>void loadSignedRecords(true);
$('refresh-signed-records').onclick=()=>void loadSignedRecords(true);
signedMore.onclick=()=>void loadSignedRecords();

function visitorTable(caption, columns, rows){
 const table=document.createElement('table');
 table.className='visitor-count-table';
 table.createCaption().textContent=caption;
 const heading=table.createTHead().insertRow();
 for(const column of columns){
  const th=document.createElement('th');
  th.scope='col';
  th.textContent=column;
  heading.append(th);
 }
 const body=table.createTBody();
 for(const row of rows){
  const line=body.insertRow();
  for(const value of row)line.insertCell().textContent=value;
 }
 return table;
}

async function loadVisitorCounts(){
 const refresh=$('visitor-refresh'),status=$('visitor-status'),results=$('visitor-results');
 if(refresh.disabled)return;
 refresh.disabled=true;
 status.textContent='Loading visitor counts…';
 try{
  const response=await fetch(U+'/functions/v1/research-visitor-counts',{headers:{apikey:K,Authorization:'Bearer '+tok}});
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'Could not load visitor counts.');
  const format=value=>BigInt(value).toLocaleString('en-US');
  const summary=visitorTable('Traffic overview',['Period','Unique browsers','Page views'],[
   ['All time',format(data.visitors),format(data.views)],
   ['Last 30 days',format(data.visitors_30),format(data.views_30)],
  ]);
  const pages=visitorTable('Pages visited in the last 30 days',['Page','Unique browsers','Views'],
   data.pages.map(row=>[row.page==='landing'?'Research landing page':'Participant registration',format(row.visitors),format(row.views)]));
  const daily=visitorTable('Daily activity in the last 30 days',['Date','Unique browsers','Views'],
   data.daily.map(row=>[row.day,format(row.visitors),format(row.views)]));
  results.replaceChildren(summary);
  if(data.pages.length)results.append(pages,daily);
  status.textContent=data.first_day?'Tracking since '+data.first_day+'.':'Tracking is active. No visits have been recorded yet.';
 }catch(error){status.textContent=error.message;}
 finally{refresh.disabled=false;}
}
$('visitor-refresh').onclick=()=>void loadVisitorCounts();

if(tok)enter().catch(e=>{$('lm').textContent=e.message;$('login').hidden=false;$('app').hidden=true});
