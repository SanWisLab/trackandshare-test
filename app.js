const KEY='trackandshare-v1';
const today=()=>new Date().toISOString().slice(0,10);
let state=JSON.parse(localStorage.getItem(KEY)||'null')||{family:{name:'My Family',members:['San']},preferences:{defaultCurrency:'EUR'},rateCache:{},personal:[],events:[]};
state.preferences=state.preferences||{defaultCurrency:'EUR'};state.preferences.customCategories=Array.isArray(state.preferences.customCategories)?state.preferences.customCategories:[];state.rateCache=state.rateCache||{};

/* Family roles: browser-only prototype model. Never treat this as authentication. */
state.family=state.family||{id:'family-demo',name:'My Family',members:['San']};
const rawMembers=Array.isArray(state.family.members)?state.family.members:[];
const memberSlug=value=>String(value||'member').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'member';
const usedMemberIds=new Set();
state.family.members=rawMembers.map((raw,i)=>{
 const source=typeof raw==='string'?{name:raw}:(raw&&typeof raw==='object'?raw:{});
 const email=String(source.email||source.mail||'').trim();
 const name=String(source.name||source.displayName||source.fullName||source.memberName||source.username||(email?email.split('@')[0]:'')||('Member '+(i+1))).trim();
 let id=String(source.id||source.userId||source.memberId||('member-'+memberSlug(name)+'-'+i));
 if(usedMemberIds.has(id))id=id+'-'+i;
 usedMemberIds.add(id);
 return {...source,id,name,email,joinedAt:source.joinedAt||new Date().toISOString()};
});
if(!state.family.members.length)state.family.members=[{id:'member-owner',name:'Family administrator',email:'',joinedAt:new Date().toISOString()}];
const resolveMemberId=candidate=>{
 if(candidate==null||candidate==='')return null;
 const value=String(candidate);
 const exact=state.family.members.find(m=>m.id===value);
 if(exact)return exact.id;
 const byName=state.family.members.find(m=>m.name.toLowerCase()===value.toLowerCase()||(m.email&&m.email.toLowerCase()===value.toLowerCase()));
 return byName?byName.id:null;
};
state.family.name=String(state.family.name||state.family.familyName||'My Family').trim()||'My Family';
state.family.familyName=state.family.name;
state.family.id=String(state.family.id||('family-'+memberSlug(state.family.name)));
state.events=Array.isArray(state.events)?state.events:[];
state.family.adminUserId=resolveMemberId(state.family.adminUserId)||state.family.members[0].id;
state.family.currentUserId=resolveMemberId(state.family.currentUserId)||state.family.adminUserId;
state.family.transferHistory=Array.isArray(state.family.transferHistory)?state.family.transferHistory:[];
state.family.invitations=Array.isArray(state.family.invitations)?state.family.invitations:[];
state.personal=Array.isArray(state.personal)?state.personal:[];
state.personal.forEach(expense=>{
 if(expense.paidByMemberId){expense.paidByMemberId=resolveMemberId(expense.paidByMemberId)||expense.paidByMemberId;return}
 if(!expense.paidBy)return;
 const legacyName=String(expense.paidBy).split('/').pop().trim().toLowerCase();
 const matchedMember=state.family.members.find(member=>String(member.name||'').trim().toLowerCase()===legacyName);
 if(matchedMember)expense.paidByMemberId=matchedMember.id;
});
const currentMember=()=>state.family.members.find(m=>m.id===state.family.currentUserId)||state.family.members[0];
const isFamilyAdmin=()=>Boolean(currentMember()&&currentMember().id===state.family.adminUserId);
const requireFamilyAdmin=action=>{if(isFamilyAdmin())return true;alert('Only the current family administrator can '+action+'.');return false};
const familyIsInEvent=event=>event.organiserFamily===state.family.name||(event.families||[]).includes(state.family.name)||(event.participants||[]).some(p=>p.familyId===state.family.id||p.familyName===state.family.name);
const activeEventsForFamily=()=>state.events.filter(event=>(event.status||'active')==='active'&&familyIsInEvent(event));
const eventFamilyRole=event=>event.organiserFamily===state.family.name?'Originator':'Participant';
const eventParticipantRecords=event=>Array.isArray(event.participants)&&event.participants.length?event.participants:(event.families||[]).map((family,i)=>({familyName:family,adminName:family===(event.organiserFamily||'')?(event.organiserMember||''):'',role:i===0?'Originator':'Participant'}));
const eventParticipantNames=event=>eventParticipantRecords(event).map(p=>p.familyName+(p.adminName?' / '+p.adminName:''));
const eventInviteUrl=event=>{const url=new URL(window.location.href);url.hash='';url.searchParams.set('joinEvent',event.inviteToken);return url.toString()};
const openEventInvitation=event=>{if(!requireFamilyAdmin('share an event invitation'))return;$('eventInviteSummary').textContent=event.name+' · '+(event.families||[]).length+' participating family/families';$('eventInviteUrl').value=eventInviteUrl(event);$('eventInviteStatus').textContent='Share this link only with the current administrator of the invited family.';$('eventInviteDialog').showModal()};

let selectedEvent=null;
let editingPersonalId=null,editingEventExpenseId=null,editingEventPaymentId=null;
const money=(n,c=state.preferences.defaultCurrency||'EUR')=>new Intl.NumberFormat(undefined,{style:'currency',currency:c}).format(Number(n||0));
const save=()=>{localStorage.setItem(KEY,JSON.stringify(state));render()};
const applyTheme=()=>{const allowed=['ocean','midnight','forest','sand','rose','violet','slate','sunrise'];const theme=allowed.includes(state.preferences.theme)?state.preferences.theme:'ocean';document.body.dataset.theme=theme;if($('themeSelect'))$('themeSelect').value=theme};
const $=id=>document.getElementById(id);

function refreshCategoryOptions(){
 const defaults=['Groceries','Housing','Transport','Utilities','Travel','Restaurants','Other'];
 const categories=[...new Set([...defaults,...(state.preferences.customCategories||[])].map(x=>String(x||'').trim()).filter(Boolean))];
 document.querySelectorAll('select[name="category"]').forEach(select=>{
  const selected=select.value||'Other';
  select.innerHTML=categories.map(value=>'<option value="'+esc(value)+'">'+esc(value)+'</option>').join('');
  select.value=categories.includes(selected)?selected:'Other';
 });
}
function resolveExpenseCategory(formData){
 const custom=String(formData.get('categoryCustom')||'').trim();
 const selected=String(formData.get('category')||'Other').trim()||'Other';
 const category=custom||selected;
 if(custom){
  state.preferences.customCategories=Array.isArray(state.preferences.customCategories)?state.preferences.customCategories:[];
  if(!state.preferences.customCategories.some(x=>String(x).toLowerCase()===custom.toLowerCase()))state.preferences.customCategories.push(custom);
  refreshCategoryOptions();
 }
 return category;
}
let receiptWorkerPromise=null,receiptActiveForm=null;
function receiptOcrStatus(form,message){const status=form.querySelector('[data-receipt-status]');if(status)status.textContent=message}
function loadReceiptOcr(form){
 if(window.Tesseract)return Promise.resolve(window.Tesseract);
 receiptOcrStatus(form,'Step 1 of 3 · Downloading the receipt-reading engine…');
 return new Promise((resolve,reject)=>{
  const existing=document.querySelector('script[data-receipt-ocr]');
  if(existing){existing.addEventListener('load',()=>window.Tesseract?resolve(window.Tesseract):reject(new Error('The OCR library loaded but did not initialise.')),{once:true});existing.addEventListener('error',()=>reject(new Error('Could not download the OCR engine. Check your internet connection and reload the page.')),{once:true});return}
  const script=document.createElement('script');script.src='https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';script.async=true;script.dataset.receiptOcr='true';
  script.onload=()=>window.Tesseract?resolve(window.Tesseract):reject(new Error('The OCR library loaded but did not initialise.'));
  script.onerror=()=>reject(new Error('Could not download the OCR engine. Check your internet connection and reload the page.'));
  document.head.appendChild(script);
 });
}
function getReceiptWorker(T,form,runId){
 if(receiptWorkerPromise)return receiptWorkerPromise;
 receiptOcrStatus(receiptActiveForm,'Step 2 of 3 · Downloading English and German reading data…');
 receiptWorkerPromise=T.createWorker('eng+deu',1,{
  langPath:'https://tessdata.projectnaptha.com/4.0.0',
  logger:m=>{
   if(!receiptActiveForm||!m)return;const p=Number.isFinite(m.progress)?' '+Math.round(m.progress*100)+'%':'';
   if(m.status==='loading tesseract core')receiptOcrStatus(receiptActiveForm,'Step 2 of 3 · Preparing the OCR engine…');
   else if(m.status==='loading language traineddata')receiptOcrStatus(receiptActiveForm,'Step 2 of 3 · Downloading English and German reading data…'+p);
   else if(m.status==='initializing api')receiptOcrStatus(receiptActiveForm,'Step 2 of 3 · Initialising the receipt reader…');
   else if(m.status==='recognizing text')receiptOcrStatus(receiptActiveForm,'Step 3 of 3 · Reading the receipt…'+p);
   else if(m.status)receiptOcrStatus(receiptActiveForm,m.status+p);
  }
 }).catch(error=>{receiptWorkerPromise=null;throw error});
 return receiptWorkerPromise;
}
/* PaddleOCR by default: the levelled photo first, the cleaned one if anything is unclear. Tesseract on request or if Paddle cannot start. */
async function readReceipt(photo,options,form,status,runId){
 const unclear=p=>['date','amount','merchant'].some(k=>!p[k].value||p[k].review);
 const stale=()=>form.dataset.receiptScanRun!==runId;
 const readings=[];
 const read=(data,label)=>{readings.push({label,text:window.ReceiptScanner.toText(data)});return window.ReceiptScanner.extract(data,options)};
 let note='';
 if(state.preferences.ocrEngine!=='tesseract'){
  try{
   let parsed=read(await window.PaddleReader.recognize(photo.original,status),'Original photo');
   if(unclear(parsed)&&!stale())parsed=window.ReceiptScanner.merge(parsed,read(await window.PaddleReader.recognize(photo.canvas,status),'Cleaned photo'));
   return {parsed,readings,engine:'PaddleOCR'};
  }catch(error){console.error(error);note=', PaddleOCR could not run: '+error.message;readings.length=0}
 }
 const T=await loadReceiptOcr(form),worker=await getReceiptWorker(T,form,runId);
 status('Reading the receipt with Tesseract…');
 let parsed=read((await worker.recognize(photo.original)).data||{},'Original photo');
 if(unclear(parsed)&&!stale())parsed=window.ReceiptScanner.merge(parsed,read((await worker.recognize(photo.canvas)).data||{},'Cleaned photo'));
 return {parsed,readings,engine:'Tesseract'+note};
}
function renderScannedText(form,readings,engine){
 const host=form.querySelector('[data-receipt-review]');if(!host)return;
 const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Show scanned text ('+engine+')';details.append(summary);
 readings.forEach(r=>{const title=document.createElement('strong'),pre=document.createElement('pre');title.textContent=r.label;pre.textContent=r.text||'(no text found)';details.append(title,pre)});
 host.append(details);
}
function addEngineChoice(form){
 const actions=form.querySelector('.receipt-scan-actions');if(!actions)return;
 const label=document.createElement('label'),select=document.createElement('select');
 label.textContent='Text reader';select.dataset.receiptEngine='1';select.add(new Option('PaddleOCR (recommended)','paddle'));select.add(new Option('Tesseract','tesseract'));
 select.value=state.preferences.ocrEngine==='tesseract'?'tesseract':'paddle';
 select.onchange=()=>{state.preferences.ocrEngine=select.value;localStorage.setItem(KEY,JSON.stringify(state));document.querySelectorAll('[data-receipt-engine]').forEach(s=>s.value=select.value)};
 label.append(select);actions.prepend(label);
}
/* Fill a field from a scan unless the user typed in it, and highlight doubtful values. */
function applyReceiptField(form,name,field,format){
 const control=form.elements[name];if(!control||control.dataset.userEdited||!field||!field.value)return;
 const editing=form===$('expenseForm')?editingPersonalId:editingEventExpenseId;
 if(editing&&String(control.value||'').trim()&&!control.dataset.scanned)return;
 const value=format?format(field.value):field.value;
 if(name==='currency'&&![...control.options].some(o=>o.value===value))control.add(new Option(value,value));
 control.value=value;control.dataset.scanned='1';control.classList.toggle('receipt-check',!!field.review);
}
function resetReceiptMarks(form){['date','amount','currency','merchant','description'].forEach(name=>{const c=form.elements[name];if(!c)return;delete c.dataset.scanned;delete c.dataset.userEdited;c.classList.remove('receipt-check')})}
function addAllCurrencies(form){
 const select=form.elements.currency;if(!select||typeof Intl.supportedValuesOf!=='function')return;
 const have=new Set([...select.options].map(o=>o.value));
 Intl.supportedValuesOf('currency').filter(c=>!have.has(c)).forEach(c=>select.add(new Option(c,c)));
}
function clearReceiptScanner(form){
  if(!form)return;resetReceiptMarks(form);if(receiptActiveForm===form)receiptActiveForm=null;form.dataset.receiptScanRun=String((Number(form.dataset.receiptScanRun)||0)+1);
  const fileInput=form.querySelector('[data-receipt-file]'),preview=form.querySelector('[data-receipt-preview]'),scan=form.querySelector('[data-receipt-scan]'),review=form.querySelector('[data-receipt-review]');
  if(fileInput)fileInput.value='';
  if(preview){if(preview.dataset.objectUrl)URL.revokeObjectURL(preview.dataset.objectUrl);delete preview.dataset.objectUrl;preview.removeAttribute('src');preview.hidden=true}
  if(review)review.replaceChildren();
  if(scan){scan.disabled=true;scan.textContent='① Choose a receipt image first';scan.classList.remove('receipt-scan-ready','is-scanning')}
  receiptOcrStatus(form,'Use your camera on mobile or upload an image.');
 }
 function renderReceiptReview(form,parsed){
  const host=form.querySelector('[data-receipt-review]');if(!host)return;host.replaceChildren();
  const labels={date:'Date',amount:'Total amount',currency:'Currency',merchant:'Shop / merchant',description:'Items / description'},rows=[];
  Object.keys(labels).forEach(key=>{const f=parsed[key];if(!f||!f.candidates)return;f.candidates.forEach(candidate=>{const value=key==='amount'?Number(candidate.value).toFixed(2):String(candidate.value),row=document.createElement('div');row.className='receipt-candidate';const detail=document.createElement('span');detail.textContent=labels[key]+': '+value+' · '+Math.round(candidate.confidence*100)+'% match score';const evidence=document.createElement('small');evidence.textContent='Read from: '+candidate.evidence;const use=document.createElement('button');use.type='button';use.className='secondary';use.textContent='Use';use.dataset.receiptField=key;use.dataset.receiptValue=value;row.append(detail,evidence,use);rows.push(row)})});
  if(!rows.length)return;const heading=document.createElement('strong');heading.textContent='Review other detected candidates';host.append(heading,...rows);
  host.querySelectorAll('[data-receipt-field]').forEach(button=>button.addEventListener('click',()=>{const control=form.elements[button.dataset.receiptField];if(control)control.value=button.dataset.receiptValue}));
 }
 function setupReceiptScanner(formId){
 const form=$(formId);if(!form)return;
 const fileInput=form.querySelector('[data-receipt-file]'),preview=form.querySelector('[data-receipt-preview]'),scan=form.querySelector('[data-receipt-scan]');
 if(!fileInput||!scan)return;
 addAllCurrencies(form);
 addEngineChoice(form);
 form.addEventListener('input',e=>{if(e.target.name){e.target.dataset.userEdited='1';e.target.classList.remove('receipt-check')}});
 scan.disabled=true;scan.textContent='① Choose a receipt image first';
 fileInput.addEventListener('change',()=>{
  const file=fileInput.files&&fileInput.files[0];
  if(!file){scan.disabled=true;scan.textContent='① Choose a receipt image first';return}
  if(!file.type.startsWith('image/')){receiptOcrStatus(form,'Please choose an image file (JPG, PNG or WebP).');fileInput.value='';scan.disabled=true;scan.textContent='① Choose a receipt image first';return}
  if(preview){if(preview.dataset.objectUrl)URL.revokeObjectURL(preview.dataset.objectUrl);preview.src=URL.createObjectURL(file);preview.dataset.objectUrl=preview.src;preview.hidden=false}
  scan.disabled=false;scan.textContent='② SCAN RECEIPT & FILL EXPENSE DETAILS';scan.classList.add('receipt-scan-ready');
  receiptOcrStatus(form,'Receipt selected. Now tap the large Scan receipt button below.');
 });
 scan.addEventListener('click',async()=>{
  const file=fileInput.files&&fileInput.files[0];if(!file){receiptOcrStatus(form,'First take a photo or choose a receipt image above.');return}
  const runId=String((Number(form.dataset.receiptScanRun)||0)+1);form.dataset.receiptScanRun=runId;receiptActiveForm=form;
  scan.disabled=true;scan.textContent='Preparing receipt reader…';scan.classList.add('is-scanning');
  receiptOcrStatus(form,'Step 1 of 3 · Starting the receipt reader…');
  const started=Date.now(),slowNotice=setTimeout(()=>{if(scan.disabled)receiptOcrStatus(form,'Still working. The first scan downloads the reading engine; keep this page open. If this message does not change, check your internet connection and reload.')},25000);
  try{
   receiptOcrStatus(form,'Cleaning up the photo…');
   const photo=await window.ReceiptImage.prepare(file);
   const options={preferredCurrency:state.preferences.defaultCurrency||'EUR',knownMerchants:[...new Set([...state.personal,...state.events.flatMap(e=>e.expenses||[])].map(x=>String(x.merchant||'').trim()).filter(Boolean))]};
   const status=message=>{if(form.dataset.receiptScanRun===runId)receiptOcrStatus(form,message)};
   const {parsed,readings,engine}=await readReceipt(photo,options,form,status,runId);
   if(form.dataset.receiptScanRun!==runId)return;
    applyReceiptField(form,'merchant',parsed.merchant);applyReceiptField(form,'description',parsed.description);applyReceiptField(form,'amount',parsed.amount,v=>Number(v).toFixed(2));applyReceiptField(form,'date',parsed.date);applyReceiptField(form,'currency',parsed.currency);
    const categorySelect=form.querySelector('select[name="category"]'),customInput=form.elements.categoryCustom;
    if(categorySelect&&parsed.category&&[...categorySelect.options].some(o=>o.value===parsed.category)){categorySelect.value=parsed.category;if(customInput)customInput.value=''}
    else if(customInput&&parsed.category!=='Other'&&!customInput.value)customInput.value=parsed.category;
    renderReceiptReview(form,parsed);
    renderScannedText(form,readings,engine);
    const keys=['date','amount','currency','merchant','description'],labels={date:'date',amount:'total',currency:'currency',merchant:'shop',description:'items'};
    const found=keys.filter(k=>parsed[k].value),check=found.filter(k=>parsed[k].review),missing=keys.filter(k=>!parsed[k].value),names=list=>list.map(k=>labels[k]).join(', ');
    receiptOcrStatus(form,found.length<2?'The photo is hard to read. Retake it flat, in good light, filling the frame, or type the details in. (Scanner v'+window.ReceiptScanner.VERSION+')':'Scan complete in '+Math.max(1,Math.round((Date.now()-started)/1000))+'s with scanner v'+window.ReceiptScanner.VERSION+' ('+engine+'). Filled: '+names(found)+'. '+(check.length?'Please check the highlighted: '+names(check)+'. ':'')+(missing.length?'Not found: '+names(missing)+'. ':'')+'Nothing is saved until you submit the form.');
  }catch(error){if(form.dataset.receiptScanRun!==runId)return;receiptWorkerPromise=null;receiptOcrStatus(form,'Receipt scan could not start: '+(error&&error.message?error.message:'Unknown OCR error')+'. Check your internet connection, reload the page and try again. You can also enter the details manually.')}
  finally{clearTimeout(slowNotice);if(receiptActiveForm===form&&form.dataset.receiptScanRun===runId)receiptActiveForm=null;if(form.dataset.receiptScanRun===runId){scan.disabled=false;scan.classList.remove('is-scanning');scan.textContent='↻ SCAN ANOTHER / RETRY'}}
 });
}

function show(view){document.querySelectorAll('.view').forEach(x=>x.classList.toggle('active',x.id===view));document.querySelectorAll('.tab').forEach(x=>x.classList.toggle('active',x.dataset.view===view));}
document.querySelectorAll('.tab').forEach(b=>b.onclick=()=>show(b.dataset.view));
const eventListElement=$('eventList');
if(eventListElement)eventListElement.addEventListener('click',event=>{
 const viewButton=event.target.closest('[data-event]');
 if(viewButton&&eventListElement.contains(viewButton)){openEvent(viewButton.dataset.event);return}
 const inviteButton=event.target.closest('[data-invite-event]');
 if(inviteButton&&eventListElement.contains(inviteButton)){
  const eventRecord=state.events.find(x=>x.id===inviteButton.dataset.inviteEvent);
  if(eventRecord)openEventInvitation(eventRecord);
 }
});

function memberDisplayName(member){return (state.family.name||state.family.familyName||'Family')+'/'+(member.name||member.displayName||member.email||'Unnamed member')}
function payerDisplayName(expense){
 const member=state.family.members.find(m=>m.id===expense.paidByMemberId);
 if(member)return memberDisplayName(member);
 const legacy=String(expense.paidBy||'').trim();
 return legacy?'Unassigned (legacy: '+legacy+')':'Unassigned';
}
function reportGroupLabel(x,mode,shared=false){if(mode==='month'){const m=String(x.date||'').slice(0,7);if(!/^\d{4}-\d{2}$/.test(m))return 'Undated';const [y,n]=m.split('-').map(Number);return new Date(y,n-1,1).toLocaleDateString(undefined,{month:'long',year:'numeric'})}if(mode==='category')return String(x.category||x.expenseCategory||x.type||'Other').trim()||'Other';if(mode==='person')return String(shared?(x.paidBy||x.fromFamily||'Unassigned'):payerDisplayName(x));return x.date||'Undated'}
function renderFamily(){
 const admin=isFamilyAdmin(),me=currentMember();
 $('familyNameInput').value=state.family.name||state.family.familyName||'';
 $('familyTitle').textContent=state.family.name||state.family.familyName||'My Family';
 $('currentRole').textContent=admin?'Family administrator':'Family member';
 $('currentRole').classList.toggle('admin-role',admin);
 $('permissionSummary').textContent=admin?'You currently hold administrator rights. You can create events, invite family members and transfer responsibility.':'You are a normal family member. You can participate in events, but cannot create events, issue invitations or transfer administrator rights.';
 $('currentProfile').innerHTML=state.family.members.map(m=>'<option value="'+esc(m.id)+'">'+esc(m.name)+(m.id===state.family.adminUserId?' · Administrator':' · Member')+'</option>').join('');
 $('currentProfile').value=state.family.currentUserId;
 $('memberCount').textContent=state.family.members.length+' member(s)';
 $('familyMembers').innerHTML=state.family.members.map(m=>'<div class="member-row"><div><strong>'+esc(memberDisplayName(m))+'</strong><small>'+esc(m.email||'No test email')+'</small></div><span class="role-pill '+(m.id===state.family.adminUserId?'admin-role':'')+'">'+(m.id===state.family.adminUserId?'Administrator':'Member')+'</span></div>').join('');
 $('adminTools').hidden=!admin;
 $('createEvent').hidden=!admin;
 $('newAdminSelect').innerHTML=state.family.members.filter(m=>m.id!==state.family.adminUserId).map(m=>'<option value="'+esc(m.id)+'">'+esc(memberDisplayName(m))+'</option>').join('');
 $('transferAdminForm').querySelector('button[type="submit"]').disabled=!admin||state.family.members.length<2;
 $('currentRole').setAttribute('aria-label',admin?'Current role: family administrator':'Current role: family member');
 $('transferAdminForm').querySelector('button[type="submit"]').textContent=state.family.members.length<2?'Add another member before transfer':'Transfer administrator rights';
 $('adminHistory').innerHTML=state.family.transferHistory.length?state.family.transferHistory.slice().reverse().map(h=>'<p><strong>'+esc(h.fromName)+'</strong> transferred administrator rights to <strong>'+esc(h.toName)+'</strong><small>'+new Date(h.at).toLocaleString()+'</small></p>').join(''):'<p class="hint">No administrator transfers yet.</p>';
}

function eventTotals(e){
 const families=e.families||[],paid={},allocation={},received={},sent={};
 families.forEach(f=>{paid[f]=0;allocation[f]=0;received[f]=0;sent[f]=0});
 (e.expenses||[]).forEach(x=>{
  const amount=Number(x.amount)||0;paid[x.paidBy]=(paid[x.paidBy]||0)+amount;
  if(x.allocations&&typeof x.allocations==='object')Object.entries(x.allocations).forEach(([family,value])=>{allocation[family]=(allocation[family]||0)+Number(value||0)});
  else if(families.length){const pct=Number(x.split??e.share??50)/100;allocation[families[0]]=(allocation[families[0]]||0)+amount*pct;if(families[1])allocation[families[1]]=(allocation[families[1]]||0)+amount*(1-pct)}
 });
 const total=(e.expenses||[]).reduce((s,x)=>s+Number(x.amount||0),0);
 (e.payments||[]).forEach(p=>{const amount=Number(p.amount)||0;received[p.toFamily]=(received[p.toFamily]||0)+amount;sent[p.fromFamily]=(sent[p.fromFamily]||0)+amount});
 const net=Object.fromEntries(families.map(f=>[f,(paid[f]||0)-(allocation[f]||0)-(received[f]||0)+(sent[f]||0)]));
 return {paid,total,allocation,received,sent,net};
}
function pieSvgMarkup(entries,total,palette,label){
 const cx=90,cy=90,r=80;
 let angle=-Math.PI/2;
 const paths=entries.map(([name,value],i)=>{
  const fraction=value/total;
  const next=angle+fraction*Math.PI*2;
  let d;
  if(fraction>=0.999999)d='M '+cx+' '+(cy-r)+' A '+r+' '+r+' 0 1 1 '+cx+' '+(cy+r)+' A '+r+' '+r+' 0 1 1 '+cx+' '+(cy-r)+' Z';
  else{
   const x1=cx+r*Math.cos(angle),y1=cy+r*Math.sin(angle);
   const x2=cx+r*Math.cos(next),y2=cy+r*Math.sin(next);
   const large=fraction>0.5?1:0;
   d='M '+cx+' '+cy+' L '+x1.toFixed(3)+' '+y1.toFixed(3)+' A '+r+' '+r+' 0 '+large+' 1 '+x2.toFixed(3)+' '+y2.toFixed(3)+' Z';
  }
  angle=next;
  return '<path d="'+d+'" fill="'+palette[i%palette.length]+'" stroke="#fff" stroke-width="1.5"><title>'+esc(name)+': '+(fraction*100).toFixed(1)+'%</title></path>';
 }).join('');
 return '<svg class="pie-disc" width="160" height="160" viewBox="0 0 180 180" preserveAspectRatio="xMidYMid meet" role="img" aria-label="'+esc(label)+'" xmlns="http://www.w3.org/2000/svg" style="display:block;flex:0 0 160px;overflow:visible">'+paths+'</svg>';
}
function render(){
 applyTheme();
 const ptotal=state.personal.reduce((s,x)=>s+Number(x.amount),0);
 $('homePersonal').textContent=money(ptotal);
 $('personalTotal').textContent=money(ptotal);
 $('personalCount').textContent=state.personal.length;
 $('homeEvents').textContent=state.events.length;
 $('homeBalance').textContent=money(state.events.reduce((s,e)=>s+Object.values(eventTotals(e).net).reduce((a,b)=>a+b,0),0));
 const requestedGroup=String($('expenseGroupBy').value||state.preferences.expenseGroupBy||'date').toLowerCase();
 const groupMode=['date','month','category','person'].includes(requestedGroup)?requestedGroup:'date';
 $('expenseGroupBy').value=groupMode;
 state.preferences.expenseGroupBy=groupMode;
 const groupLabel=expense=>{
  const date=String(expense.date||'Undated');
  if(groupMode==='month'){
   if(!/^\d{4}-\d{2}/.test(date))return 'Undated';
   const [year,month]=date.split('-').map(Number);
   return new Date(year,month-1,1).toLocaleDateString(undefined,{month:'long',year:'numeric'});
  }
  if(groupMode==='category')return expense.category||'Other';
  if(groupMode==='person')return payerDisplayName(expense);
  return date==='Undated'?'Undated':new Date(date+'T00:00:00').toLocaleDateString(undefined,{day:'numeric',month:'long',year:'numeric'});
 };
 const groupedExpenses=new Map();
 state.personal.forEach(expense=>{const key=groupLabel(expense);if(!groupedExpenses.has(key))groupedExpenses.set(key,[]);groupedExpenses.get(key).push(expense)});
 const groupEntries=[...groupedExpenses.entries()].sort((a,b)=>{
  if(groupMode==='date'||groupMode==='month')return b[1].reduce((v,x)=>x.date>v?x.date:v,'').localeCompare(a[1].reduce((v,x)=>x.date>v?x.date:v,''));
  return a[0].localeCompare(b[0],undefined,{sensitivity:'base'});
 });
 $('personalGroups').innerHTML=groupEntries.map(([label,expenses])=>{
  const ordered=expenses.slice().sort((a,b)=>(b.date||'').localeCompare(a.date||''));
  const currencies=[...new Set(ordered.map(x=>x.currency||state.preferences.defaultCurrency||'EUR'))];
  const subtotal=currencies.map(currency=>money(ordered.filter(x=>(x.currency||state.preferences.defaultCurrency||'EUR')===currency).reduce((sum,x)=>sum+Number(x.amount||0),0),currency)).join(' · ');
  return '<details class="expense-group" open><summary><span class="expense-group-title">'+esc(label)+'</span><span class="expense-group-meta">'+ordered.length+' '+(ordered.length===1?'entry':'entries')+' · '+subtotal+'</span></summary><div class="table-wrap"><table class="expense-group-table"><thead><tr><th>Date</th><th>Description</th><th>Category</th><th>Paid by</th><th class="num">Amount</th><th>Actions</th></tr></thead><tbody>'+ordered.map(x=>'<tr><td>'+esc(x.date||'—')+'</td><td>'+esc(expenseDisplayDescription(x))+'</td><td>'+esc(x.category||'Other')+'</td><td>'+esc(payerDisplayName(x))+'</td><td class="num">'+money(x.amount,x.currency)+'</td><td class="row-actions"><button type="button" class="text-action" data-edit-personal="'+esc(x.id)+'">Edit</button><button type="button" class="text-action danger" data-delete-personal="'+esc(x.id)+'">Delete</button></td></tr>').join('')+'</tbody></table></div></details>';
 }).join('')||'<div class="empty-expenses"><span>Nothing recorded yet</span><p>Add your first expense to start tracking your family spending.</p></div>';
 const activeFamilyEvents=activeEventsForFamily();
 $('eventParticipationSummary').innerHTML='<div><strong>'+activeFamilyEvents.length+' / 3</strong><span>active shared-event participations</span></div><p>'+(activeFamilyEvents.length>=3?'Your family has reached the standard participation limit. An upgrade is required for another active event.':'Your family can participate in '+(3-activeFamilyEvents.length)+' more active event(s) on the standard plan.')+'</p>';
 $('eventList').innerHTML=state.events.map(e=>{
  e.families=Array.isArray(e.families)?e.families:[];e.expenses=Array.isArray(e.expenses)?e.expenses:[];e.payments=Array.isArray(e.payments)?e.payments:[];
  const names=eventParticipantNames(e),role=eventFamilyRole(e),status=e.status||'active',total=eventTotals(e).total;
  const canShare=isFamilyAdmin()&&e.organiserFamily===state.family.name&&Boolean(e.inviteToken)&&status==='active';
  return '<article class="event-card '+(status==='completed'?'event-completed':'')+'"><div class="event-card-top"><span class="event-role '+(role==='Originator'?'originator':'participant')+'">'+esc(role)+'</span><span class="event-status">'+(status==='completed'?'Completed':'Active')+'</span></div><h3>'+esc(e.name)+'</h3><p class="event-date">'+esc(e.date||'Date not set')+' · '+esc(e.currency||'EUR')+'</p><div class="event-card-stats"><div><strong>'+names.length+'</strong><span>Families</span></div><div><strong>'+e.expenses.length+'</strong><span>Expenses</span></div><div><strong>'+e.payments.length+'</strong><span>Payments</span></div></div><div class="event-card-participants"><small>PARTICIPATING FAMILIES</small><span>'+names.map(esc).join(' · ')+'</span></div><div class="event-card-total"><span>Total recorded</span><strong>'+money(total,e.currency||'EUR')+'</strong></div><div class="event-card-actions"><button class="secondary" data-event="'+esc(e.id)+'">View event</button>'+(canShare?'<button class="ghost" data-invite-event="'+esc(e.id)+'">Share invitation</button>':'')+'</div></article>';
 }).join('')||'<div class="panel event-empty"><h3>No shared events yet</h3><p>Create an event and invite another family administrator to participate.</p></div>';
 $('reportPersonal').textContent=money(ptotal);
 const currencySelect=$('reportCurrency'),currencies=[...new Set(state.personal.map(x=>x.currency||state.preferences.defaultCurrency||'EUR'))].sort();
 const oldCurrency=currencySelect.value;
 currencySelect.innerHTML='<option value="ALL">All currencies</option>'+currencies.map(c=>'<option value="'+esc(c)+'">'+esc(c)+'</option>').join('');
 currencySelect.value=currencies.includes(oldCurrency)?oldCurrency:(currencies.includes(state.preferences.defaultCurrency)?state.preferences.defaultCurrency:(currencies[0]||'ALL'));
 const selectedCurrency=currencySelect.value;
 const fromDate=$('reportFrom').value,toDate=$('reportTo').value;
 const dateFilteredPersonal=state.personal.filter(x=>(!fromDate||x.date>=fromDate)&&(!toDate||x.date<=toDate));
 const currencyExpenses=(selectedCurrency==='ALL'?dateFilteredPersonal:dateFilteredPersonal.filter(x=>(x.currency||state.preferences.defaultCurrency||'EUR')===selectedCurrency));
 const totalForCurrency=currencyExpenses.reduce((s,x)=>s+Number(x.amount),0);
 $('reportPersonal').textContent=selectedCurrency==='ALL'?currencies.map(c=>money(state.personal.filter(x=>(x.currency||state.preferences.defaultCurrency||'EUR')===c).reduce((s,x)=>s+Number(x.amount),0),c)).join('  ·  ')||money(0):money(totalForCurrency,selectedCurrency);
 const categoryTotals={},memberTotals={};
 currencyExpenses.forEach(x=>{
  const cat=x.category||'Other';categoryTotals[cat]=(categoryTotals[cat]||0)+Number(x.amount);
  const payer=payerDisplayName(x);memberTotals[payer]=(memberTotals[payer]||0)+Number(x.amount);
 });
 const pie=(targetId,totals,currency)=>{
  const entries=Object.entries(totals).filter(([,v])=>v>0).sort((a,b)=>b[1]-a[1]);
  const total=entries.reduce((s,[,v])=>s+v,0);
  const target=$(targetId);
  if(!entries.length){target.innerHTML='<p class="hint">No expenses available for this chart.</p>';return}
  if(selectedCurrency==='ALL'&&currencies.length>1){target.innerHTML='<p class="hint">Select one currency to compare category or member shares accurately. Different currencies are not added together.</p>';return}
  let cursor=0;const palette=['#1769aa','#18a078','#e6a23c','#8b6bc8','#d66b75','#4d9ca8','#8a9b45','#d18a52'];
  const stops=entries.map(([name,value],i)=>{const from=cursor;cursor+=value/total*100;return palette[i%palette.length]+' '+from.toFixed(2)+'% '+cursor.toFixed(2)+'%'}).join(',');
  target.innerHTML=pieSvgMarkup(entries,total,palette,'Pie chart showing '+entries.map(([n,v])=>n+' '+(v/total*100).toFixed(1)+' percent').join(', '))+'<div class="pie-legend">'+entries.map(([name,value],i)=>'<div class="legend-row"><span class="legend-swatch" style="background:'+palette[i%palette.length]+'"></span><span class="legend-name">'+esc(name)+'</span><strong>'+money(value,currency)+'</strong><small>'+(value/total*100).toFixed(1)+'%</small></div>').join('')+'</div>';
 };
 pie('categoryPie',categoryTotals,selectedCurrency==='ALL'?(currencies[0]||'EUR'):selectedCurrency);
 pie('memberPie',memberTotals,selectedCurrency==='ALL'?(currencies[0]||'EUR'):selectedCurrency);
 const memberRows=Object.entries(memberTotals).sort((a,b)=>b[1]-a[1]).map(([name,value])=>'<tr><td>'+esc(name)+'</td><td class="num">'+money(value,selectedCurrency==='ALL'?(currencies[0]||'EUR'):selectedCurrency)+'</td><td class="num">'+currencyExpenses.filter(x=>payerDisplayName(x)===name).length+'</td></tr>').join('');
 const memberTotalsTarget=$('memberTotalsRows');if(memberTotalsTarget)memberTotalsTarget.innerHTML=memberRows||'<tr><td colspan="3">No member expenses for this currency.</td></tr>';
 const monthSelect=$('reportMonth'),oldMonth=monthSelect.value,months=[...new Set(currencyExpenses.map(x=>(x.date||'').slice(0,7)).filter(Boolean))].sort().reverse();
 monthSelect.innerHTML='<option value="ALL">All months</option>'+months.map(m=>'<option value="'+m+'">'+m+'</option>').join('');
 monthSelect.value=months.includes(oldMonth)?oldMonth:'ALL';
 // Annual cash-flow matrix, independent of the detail grouping and month selector.
 const cashCategories=Array.from($('expenseForm').elements.category.options).map(o=>o.value||o.textContent.trim()).filter(Boolean);
 const cashCurrencies=selectedCurrency==='ALL'?[...new Set(dateFilteredPersonal.map(x=>x.currency||state.preferences.defaultCurrency||'EUR'))].sort():[selectedCurrency];
 if(!cashCurrencies.length)cashCurrencies.push(state.preferences.defaultCurrency||'EUR');
 const cashYears=[...new Set(dateFilteredPersonal.map(x=>String(x.date||'').slice(0,4)).filter(y=>/^\d{4}$/.test(y)))].sort();
 if(!cashYears.length)cashYears.push(String(new Date().getFullYear()));
 const cashMonths=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
 $('cashFlowTableWrap').innerHTML=cashYears.map(year=>cashCurrencies.map(cur=>{
  const rows=cashCategories.map(category=>{const values=Array.from({length:12},(_,i)=>dateFilteredPersonal.filter(x=>(x.currency||state.preferences.defaultCurrency||'EUR')===cur&&String(x.date||'').slice(0,4)===year&&Number(String(x.date||'').slice(5,7))===i+1&&(String(x.category||'Other').trim()||'Other')===category).reduce((sum,x)=>sum+(Number(x.amount)||0),0));return {category,values,total:values.reduce((sum,v)=>sum+v,0)}});
  const monthly=Array.from({length:12},(_,i)=>rows.reduce((sum,row)=>sum+row.values[i],0)),annual=monthly.reduce((sum,v)=>sum+v,0);
  return '<div class="cashflow-year-block"><h4>'+esc(year)+' · '+esc(cur)+'</h4><div class="table-wrap"><table class="cashflow-table"><thead><tr><th>Type</th><th>Category</th>'+cashMonths.map(m=>'<th class="num">'+m+'</th>').join('')+'<th class="num">Total</th></tr></thead><tbody>'+rows.map(row=>'<tr><td>Expense</td><td>'+esc(row.category)+'</td>'+row.values.map(v=>'<td class="num">'+money(v,cur)+'</td>').join('')+'<td class="num">'+money(row.total,cur)+'</td></tr>').join('')+'<tr class="cashflow-total-row"><th colspan="2">Total monthly expense outflow</th>'+monthly.map(v=>'<th class="num">'+money(v,cur)+'</th>').join('')+'<th class="num">'+money(annual,cur)+'</th></tr></tbody></table></div></div>';
 }).join('')).join('')||'<p class="hint">No personal expenses in the selected reporting period.</p>';
 const personalGroupMode=$('reportPersonalGroupBy').value||'date';
  const groupedRows=(items,mode,shared=false)=>{const groups=new Map();items.forEach(x=>{const label=reportGroupLabel(x,mode,shared);if(!groups.has(label))groups.set(label,[]);groups.get(label).push(x)});let entries=[...groups.entries()];entries.sort((a,b)=>mode==='date'||mode==='month'?String(b[1][0].date||'').localeCompare(String(a[1][0].date||'')):a[0].localeCompare(b[0],undefined,{sensitivity:'base'}));return entries.map(([label,rows])=>'<tr class="report-group-row"><th colspan="'+(shared?6:5)+'">'+esc(label)+' <span>· '+rows.length+' '+(rows.length===1?'entry':'entries')+'</span></th></tr>'+rows.slice().sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))).map(x=>shared?'<tr><td>'+esc(x.date||'—')+'</td><td>'+esc(x.eventName||'—')+'</td><td>'+esc(expenseDisplayDescription(x))+'</td><td>'+esc(x.category||'Other')+'</td><td>'+esc(x.paidBy||'Unassigned')+'</td><td class="num">'+money(x.amount,x.eventCurrency)+'</td></tr>':'<tr><td>'+esc(x.date||'—')+'</td><td>'+esc(expenseDisplayDescription(x))+'</td><td>'+esc(x.category||'Other')+'</td><td>'+esc(payerDisplayName(x))+'</td><td class="num">'+money(x.amount,x.currency)+'</td></tr>').join('')).join('')};
  const personalMonthEntries=currencyExpenses.filter(x=>monthSelect.value==='ALL'||(x.date||'').slice(0,7)===monthSelect.value);
  const categorySummaryGroups=new Map();
  personalMonthEntries.forEach(x=>{const cur=x.currency||state.preferences.defaultCurrency||'EUR',cat=String(x.category||'Other').trim()||'Other',key=cur+'|'+cat;if(!categorySummaryGroups.has(key))categorySummaryGroups.set(key,{currency:cur,category:cat,total:0,count:0});const row=categorySummaryGroups.get(key);row.total+=Number(x.amount)||0;row.count++});
  const totalsByCurrency=new Map();categorySummaryGroups.forEach(row=>totalsByCurrency.set(row.currency,(totalsByCurrency.get(row.currency)||0)+row.total));
  const categorySummary=[...categorySummaryGroups.values()].sort((a,b)=>a.currency.localeCompare(b.currency)||b.total-a.total).map(row=>{const total=totalsByCurrency.get(row.currency)||0;return '<tr><td>'+esc(row.category)+(selectedCurrency==='ALL'&&currencies.length>1?' <small class="currency-tag">'+esc(row.currency)+'</small>':'')+'</td><td class="num">'+row.count+'</td><td class="num">'+(total?((row.total/total)*100).toFixed(1)+'%':'—')+'</td><td class="num">'+money(row.total,row.currency)+'</td></tr>'}).join('');
 $('categorySummaryRows').innerHTML=categorySummary||'<tr><td colspan="4">No expenses for the selected period.</td></tr>';
  const reportRows=groupedRows(personalMonthEntries,personalGroupMode,false);
 $('reportExpenseRows').innerHTML=reportRows||'<tr><td colspan="5">No expenses for the selected month.</td></tr>';
 $('reportCurrencyNote').textContent=selectedCurrency==='ALL'&&currencies.length>1?'Multiple currencies are kept separate. Select a single currency to view comparable pie charts and member totals.':'Report amounts use the selected expense currency; no currency conversion is applied.';
 const selectedReportIds=Array.isArray(state.preferences.sharedReportEventIds)?state.preferences.sharedReportEventIds:null;
 const reportEvents=state.events.filter(e=>!selectedReportIds||selectedReportIds.includes(e.id)).map(e=>({...e,expenses:(e.expenses||[]).filter(x=>(!fromDate||!x.date||x.date>=fromDate)&&(!toDate||!x.date||x.date<=toDate)),payments:(e.payments||[]).filter(x=>(!fromDate||!x.date||x.date>=fromDate)&&(!toDate||!x.date||x.date<=toDate))})).filter(e=>e.expenses.length||(e.payments||[]).length);
 const chooser=$('sharedEventChooser');if(chooser){const selected=selectedReportIds||state.events.map(e=>e.id);chooser.innerHTML='<div class="event-picker-toolbar"><strong>Include events</strong><button type="button" class="text-action" id="selectAllReportEvents">Select all</button><button type="button" class="text-action" id="clearReportEvents">Clear</button></div><div class="event-picker-list">'+(state.events.map(e=>'<label class="event-picker-option"><input type="checkbox" data-report-event="'+esc(e.id)+'" '+(selected.includes(e.id)?'checked':'')+'><span>'+esc(e.name)+'</span><small>'+esc(e.date||'')+' · '+esc(e.currency||'EUR')+'</small></label>').join('')||'<p class="hint">No shared events available.</p>')+'</div><p class="hint">'+selected.filter(id=>state.events.some(e=>e.id===id)).length+' of '+state.events.length+' events selected. This selection applies to charts, statements, PDF and Excel.</p>';
  chooser.querySelectorAll('[data-report-event]').forEach(box=>box.addEventListener('change',()=>{state.preferences.sharedReportEventIds=[...chooser.querySelectorAll('[data-report-event]:checked')].map(x=>x.dataset.reportEvent);save()}));const all=$('selectAllReportEvents'),none=$('clearReportEvents');if(all)all.onclick=()=>{state.preferences.sharedReportEventIds=state.events.map(e=>e.id);save()};if(none)none.onclick=()=>{state.preferences.sharedReportEventIds=[];save()};}

 const sharedCurrencies=[...new Set(reportEvents.flatMap(e=>[...(e.expenses||[]).map(x=>x.currency||e.currency||'EUR'),...(e.payments||[]).map(x=>x.currency||e.currency||'EUR')]))].sort();
 const sharedSelect=$('sharedReportCurrency'),oldSharedCurrency=sharedSelect.value;
 sharedSelect.innerHTML='<option value="ALL">All currencies</option>'+sharedCurrencies.map(c=>'<option value="'+esc(c)+'">'+esc(c)+'</option>').join('');
 sharedSelect.value=sharedCurrencies.includes(oldSharedCurrency)?oldSharedCurrency:'ALL';
 const chosenSharedCurrency=sharedSelect.value;
 const sharedEntries=reportEvents.flatMap(e=>(e.expenses||[]).filter(x=>chosenSharedCurrency==='ALL'||(x.currency||e.currency||'EUR')===chosenSharedCurrency).map(x=>({...x,eventName:e.name,eventCurrency:x.currency||e.currency||'EUR'})));
 const sharedCategoryTotals={},sharedFamilyTotals={};
 reportEvents.forEach(eventRecord=>{
  const families=Array.isArray(eventRecord.families)?eventRecord.families:[];
  (eventRecord.expenses||[]).forEach(expense=>{
   const currency=expense.currency||eventRecord.currency||'EUR';
   if(chosenSharedCurrency!=='ALL'&&currency!==chosenSharedCurrency)return;
   const amount=Number(expense.amount)||0;
   if(amount<=0)return;
   const category=String(expense.category||'Other').trim()||'Other';
   sharedCategoryTotals[category]=(sharedCategoryTotals[category]||0)+amount;

   // The family pie represents each family's allocated expense share,
   // not which family happened to pay the supplier.
   const allocations={};
   if(expense.allocations&&typeof expense.allocations==='object'){
    Object.entries(expense.allocations).forEach(([family,value])=>{
     allocations[family]=(allocations[family]||0)+(Number(value)||0);
    });
   }else if(families.length){
    const split=Math.min(100,Math.max(0,Number(expense.split??eventRecord.share??50)))/100;
    allocations[families[0]]=(allocations[families[0]]||0)+amount*split;
    if(families[1])allocations[families[1]]=(allocations[families[1]]||0)+amount*(1-split);
   }
   Object.entries(allocations).forEach(([family,value])=>{
    if(value>0)sharedFamilyTotals[family]=(sharedFamilyTotals[family]||0)+value;
   });
  });
 });
 const renderSharedPie=(targetId,totals,currency)=>{
  const entries=Object.entries(totals).filter(([,v])=>v>0).sort((a,b)=>b[1]-a[1]),total=entries.reduce((s,[,v])=>s+v,0),target=$(targetId);
  if(!entries.length){target.innerHTML='<div class="report-empty-state"><strong>No shared expenses to chart</strong><p>Record an expense inside a shared event, then refresh this report. Payments are shown separately and do not create expense-chart values.</p></div>';return}
  if(chosenSharedCurrency==='ALL'&&sharedCurrencies.length>1){target.innerHTML='<p class="hint">Select one currency to compare these amounts.</p>';return}
  const colors=['#1769aa','#18a078','#e6a23c','#8b6bc8','#d66b75','#4d9ca8','#8a9b45','#d18a52'];let cursor=0;
  const stops=entries.map(([n,v],i)=>{const from=cursor;cursor+=v/total*100;return colors[i%colors.length]+' '+from.toFixed(2)+'% '+cursor.toFixed(2)+'%'}).join(',');
  target.innerHTML=pieSvgMarkup(entries,total,colors,'Shared expense chart: '+entries.map(([n,v])=>n+' '+(v/total*100).toFixed(1)+' percent').join(', '))+'<div class="pie-legend">'+entries.map(([n,v],i)=>'<div class="legend-row"><span class="legend-swatch" style="background:'+colors[i%colors.length]+'"></span><span class="legend-name">'+esc(n)+'</span><strong>'+money(v,currency)+'</strong><small>'+(v/total*100).toFixed(1)+'%</small></div>').join('')+'</div>';
 };
 renderSharedPie('sharedCategoryPie',sharedCategoryTotals,chosenSharedCurrency==='ALL'?(sharedCurrencies[0]||'EUR'):chosenSharedCurrency);
 renderSharedPie('sharedFamilyPie',sharedFamilyTotals,chosenSharedCurrency==='ALL'?(sharedCurrencies[0]||'EUR'):chosenSharedCurrency);
 const settlementRows=[];
 const balanceRows=reportEvents.flatMap(e=>{
  const currenciesForEvent=chosenSharedCurrency==='ALL'?[...new Set([...(e.expenses||[]).map(x=>x.currency||e.currency||'EUR'),...(e.payments||[]).map(x=>x.currency||e.currency||'EUR')])]:[chosenSharedCurrency];
  return currenciesForEvent.flatMap(cur=>{
   const expensesForCurrency=(e.expenses||[]).filter(x=>(x.currency||e.currency||'EUR')===cur);
   const paymentsForCurrency=(e.payments||[]).filter(x=>(x.currency||e.currency||'EUR')===cur);
   if(!expensesForCurrency.length&&!paymentsForCurrency.length)return [];
   const totals=eventTotals({...e,expenses:expensesForCurrency,payments:paymentsForCurrency});
   return (e.families||[]).map(f=>{
    const net=Number(totals.net[f]||0),status=Math.abs(net)<0.005?'Settled':net>0?'Receivable':'Payable';
    return '<tr><td>'+esc(e.name)+'<small class="currency-tag">'+esc(cur)+'</small></td><td>'+esc(f)+'</td><td class="num">'+money(totals.paid[f]||0,cur)+'</td><td class="num">'+money(totals.allocation[f]||0,cur)+'</td><td class="num">'+money(totals.sent[f]||0,cur)+'</td><td class="num">'+money(totals.received[f]||0,cur)+'</td><td class="num balance-value '+(net>0.005?'positive':net< -0.005?'negative':'')+'">'+(net>0?'+':'')+money(net,cur)+'</td><td><span class="balance-status '+(status.toLowerCase())+'">'+status+'</span></td></tr>';
   });
  });
 });
 $('sharedSettlementRows').innerHTML=balanceRows.join('')||'<tr><td colspan="8">No event balances for the selected date range.</td></tr>';
 const familyLedger=[];
 reportEvents.forEach(e=>{
  const families=e.families||[],eventCurrency=x=>x.currency||e.currency||'EUR';
  (e.expenses||[]).filter(x=>chosenSharedCurrency==='ALL'||eventCurrency(x)===chosenSharedCurrency).forEach(x=>{
   const amount=Number(x.amount)||0,alloc={};
   if(x.allocations&&typeof x.allocations==='object')Object.entries(x.allocations).forEach(([f,v])=>alloc[f]=Number(v)||0);
   else if(families.length){const pct=Number(x.split??e.share??50)/100;alloc[families[0]]=amount*pct;if(families[1])alloc[families[1]]=amount*(1-pct)}
   families.forEach(f=>{const paid=f===x.paidBy?amount:0,share=Number(alloc[f]||0);familyLedger.push({date:x.date||'',event:e.name||'',family:f,type:'Expense',category:x.category||'Other',reference:expenseDisplayDescription(x),from:x.paidBy||'Unassigned',to:'',paid,share,sent:0,received:0,net:paid-share,currency:eventCurrency(x)})});
  });
  (e.payments||[]).filter(x=>chosenSharedCurrency==='ALL'||eventCurrency(x)===chosenSharedCurrency).forEach(x=>{const amount=Number(x.amount)||0;[x.fromFamily,x.toFamily].filter((f,i,arr)=>f&&arr.indexOf(f)===i).forEach(f=>{const sender=f===x.fromFamily,receiver=f===x.toFamily;familyLedger.push({date:x.date||'',event:e.name||'',family:f,type:'Payment',category:'Payment',reference:x.note||'Settlement payment',from:x.fromFamily||'',to:x.toFamily||'',paid:0,share:0,sent:sender?amount:0,received:receiver?amount:0,net:(receiver?amount:0)-(sender?amount:0),currency:eventCurrency(x)})})});
 });
 const familyGroups=new Map();familyLedger.forEach(row=>{if(!familyGroups.has(row.family))familyGroups.set(row.family,[]);familyGroups.get(row.family).push(row)});
 const familyLedgerHtml=[...familyGroups.entries()].sort((a,b)=>a[0].localeCompare(b[0],undefined,{sensitivity:'base'})).map(([family,rows])=>{const dates=new Map();rows.forEach(row=>{const key=row.date||'Undated';if(!dates.has(key))dates.set(key,[]);dates.get(key).push(row)});const dateRows=[...dates.entries()].sort((a,b)=>b[0].localeCompare(a[0])).map(([date,items])=>'<tr class="report-group-row"><th colspan="11">'+esc(date)+' <span>· '+items.length+' entries</span></th></tr>'+items.sort((a,b)=>a.event.localeCompare(b.event)||a.type.localeCompare(b.type)).map(x=>'<tr><td>'+esc(x.date||'—')+'</td><td>'+esc(x.event)+'</td><td>'+esc(x.type)+'</td><td>'+esc(x.category)+(x.reference?' · '+esc(x.reference):'')+'</td><td>'+esc(x.from||'—')+'</td><td>'+esc(x.to||'—')+'</td><td class="num">'+money(x.paid,x.currency)+'</td><td class="num">'+money(x.share,x.currency)+'</td><td class="num">'+money(x.sent,x.currency)+'</td><td class="num">'+money(x.received,x.currency)+'</td><td class="num balance-value">'+(x.net>0?'+':'')+money(x.net,x.currency)+'</td></tr>').join('')).join('');return '<tr class="report-group-row family-ledger-family"><th colspan="11">'+esc(family)+' <span>· '+rows.length+' entries</span></th></tr>'+dateRows}).join('');
 $('sharedFamilyLedgerRows').innerHTML=familyLedgerHtml||'<tr><td colspan="11">No family activity for the selected period.</td></tr>';
 const settlementInstructions=[];
 reportEvents.forEach(e=>{const curs=chosenSharedCurrency==='ALL'?[...new Set([...(e.expenses||[]).map(x=>x.currency||e.currency||'EUR'),...(e.payments||[]).map(x=>x.currency||e.currency||'EUR')])]:[chosenSharedCurrency];curs.forEach(cur=>{const ex=(e.expenses||[]).filter(x=>(x.currency||e.currency||'EUR')===cur),pay=(e.payments||[]).filter(x=>(x.currency||e.currency||'EUR')===cur);if(!ex.length&&!pay.length)return;const totals=eventTotals({...e,expenses:ex,payments:pay}),debtors=(e.families||[]).map(f=>({family:f,amount:Math.max(0,-Number(totals.net[f]||0))})).filter(x=>x.amount>0.005),creditors=(e.families||[]).map(f=>({family:f,amount:Math.max(0,Number(totals.net[f]||0))})).filter(x=>x.amount>0.005);let di=0,ci=0;while(di<debtors.length&&ci<creditors.length){const amount=Math.min(debtors[di].amount,creditors[ci].amount);if(amount>0.005)settlementInstructions.push({event:e.name,currency:cur,from:debtors[di].family,to:creditors[ci].family,amount});debtors[di].amount-=amount;creditors[ci].amount-=amount;if(debtors[di].amount<0.005)di++;if(creditors[ci].amount<0.005)ci++}})});
 $('sharedSettlementInstructions').innerHTML=settlementInstructions.map(x=>'<tr><td>'+esc(x.event)+'</td><td>'+esc(x.currency)+'</td><td>'+esc(x.from)+'</td><td>'+esc(x.to)+'</td><td class="num balance-value">'+money(x.amount,x.currency)+'</td></tr>').join('')||'<tr><td colspan="5">No outstanding family-to-family payments for the selected period.</td></tr>';

 $('sharedExpenseRows').innerHTML=groupedRows(sharedEntries,$('reportSharedGroupBy').value||'date',true)||'<tr><td colspan="6">No shared expenses in this date range.</td></tr>';
 const paymentRows=reportEvents.flatMap(e=>(e.payments||[]).filter(p=>chosenSharedCurrency==='ALL'||(p.currency||e.currency||'EUR')===chosenSharedCurrency).map(p=>'<tr><td>'+esc(p.date||'—')+'</td><td>'+esc(e.name)+'</td><td>'+esc(p.fromFamily||'—')+'</td><td>'+esc(p.toFamily||'—')+'</td><td>'+esc(p.note||'—')+'</td><td class="num">'+money(p.amount,p.currency||e.currency||'EUR')+'</td></tr>'));
 $('sharedPaymentRows').innerHTML=paymentRows.join('')||'<tr><td colspan="6">No payments recorded for the selected date range.</td></tr>';

 renderFamily();
}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function expenseDisplayDescription(x){const merchant=String(x&&x.merchant||'').trim(),description=String(x&&x.description||'').trim();return merchant&&description&&merchant.toLowerCase()!==description.toLowerCase()?merchant+' — '+description:(merchant||description||'—')}
function populatePersonalPayers(selected=''){const payer=$('personalPaidBy');payer.innerHTML='<option value="">Select a registered family member</option>'+state.family.members.filter(m=>m.id&&memberDisplayName(m).trim()).map(m=>'<option value="'+esc(m.id)+'">'+esc(memberDisplayName(m))+'</option>').join('');payer.disabled=!state.family.members.length;payer.value=selected||(state.family.members.some(m=>m.id===state.family.currentUserId)?state.family.currentUserId:'')}
$('addPersonal').onclick=()=>{editingPersonalId=null;clearReceiptScanner($('expenseForm'));$('expenseForm').reset();$('expenseForm').querySelector('.dialog-head h2').textContent='Add personal expense';$('expenseForm').querySelector('[type="submit"]').textContent='Save expense';$('expenseForm').date.value=today();$('expenseForm').currency.value=state.preferences.defaultCurrency||'EUR';populatePersonalPayers();$('expenseDialog').showModal()};$('createEvent').onclick=()=>{if(!requireFamilyAdmin('create an event'))return;if(activeEventsForFamily().length>=3){alert('Your family is already participating in 3 active shared events. Complete an event or arrange a paid-plan upgrade for the event creator before adding another.');return}$('eventForm').reset();$('eventForm').date.value=today();$('eventForm').eventCurrency.value=state.preferences.defaultCurrency||'EUR';$('eventOriginFamily').textContent=state.family.name+' / '+currentMember().name;$('eventOriginAdmin').textContent='You are the current family administrator';$('eventDialog').showModal()};document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
$('expenseForm').onsubmit=e=>{e.preventDefault();const f=new FormData(e.target),paidMember=state.family.members.find(m=>m.id===f.get('paidByMemberId'));if(!paidMember){alert('Select a registered member of this family as the payer.');return}const values={description:String(f.get('description')||'').trim(),merchant:String(f.get('merchant')||'').trim(),amount:Number(f.get('amount')),currency:String(f.get('currency')||'EUR'),date:String(f.get('date')||''),category:resolveExpenseCategory(f),paidByMemberId:paidMember.id};if(!values.description||!Number.isFinite(values.amount)||values.amount<=0||!values.date){alert('Complete all expense fields with a valid amount and date.');return}if(editingPersonalId){const index=state.personal.findIndex(x=>x.id===editingPersonalId);if(index<0){alert('This expense no longer exists.');return}state.personal[index]={...state.personal[index],...values,updatedAt:new Date().toISOString()}}else state.personal.push({id:crypto.randomUUID(),...values,createdAt:new Date().toISOString()});editingPersonalId=null;e.target.reset();$('expenseDialog').close();save()};
$('personalGroups').addEventListener('click',event=>{const edit=event.target.closest('[data-edit-personal]'),del=event.target.closest('[data-delete-personal]');if(edit){const item=state.personal.find(x=>x.id===edit.dataset.editPersonal);if(!item)return;editingPersonalId=item.id;const form=$('expenseForm');clearReceiptScanner(form);form.description.value=item.description||'';form.merchant.value=item.merchant||'';form.amount.value=item.amount;form.currency.value=item.currency||state.preferences.defaultCurrency||'EUR';form.date.value=item.date||today();form.category.value=item.category||'Other';form.categoryCustom.value='';populatePersonalPayers(item.paidByMemberId||'');form.querySelector('.dialog-head h2').textContent='Edit personal expense';form.querySelector('[type="submit"]').textContent='Save changes';$('expenseDialog').showModal()}if(del){const item=state.personal.find(x=>x.id===del.dataset.deletePersonal);if(!item||!confirm('Delete “'+item.description+'” ('+money(item.amount,item.currency)+')? This cannot be undone.'))return;state.personal=state.personal.filter(x=>x.id!==item.id);save()}});
$('eventForm').onsubmit=e=>{
 e.preventDefault();if(!requireFamilyAdmin('create an event'))return;
 if(activeEventsForFamily().length>=3){alert('Your family has reached the 3-event limit. A paid-plan upgrade for the event creator is required for another active event.');return}
 const f=new FormData(e.target),name=String(f.get('name')||'').trim();if(!name){alert('Enter an event name.');return}
 const organiser=state.family.name,admin=currentMember(),eventId=crypto.randomUUID();
 const event={id:eventId,name,date:f.get('date'),currency:f.get('eventCurrency')||state.preferences.defaultCurrency||'EUR',organiserFamily:organiser,organiserFamilyId:state.family.id,organiserMember:admin.name,organiserAdminUserId:admin.id,families:[organiser],participants:[{familyId:state.family.id,familyName:organiser,adminUserId:admin.id,adminName:admin.name,role:'Originator',joinedAt:new Date().toISOString()}],inviteToken:crypto.randomUUID(),status:'active',createdAt:new Date().toISOString(),expenses:[],payments:[],reminders:{enabled:f.get('reminders')==='on',frequency:f.get('frequency')||'weekly',time:f.get('time')||'09:00',timeZone:f.get('timeZone')||'Europe/Vienna'}};
 state.events.push(event);e.target.reset();$('eventDialog').close();save();openEventInvitation(event);
};
function openEvent(id){
 selectedEvent=state.events.find(x=>x.id===id);if(!selectedEvent)return;
 selectedEvent.expenses=Array.isArray(selectedEvent.expenses)?selectedEvent.expenses:[];
 selectedEvent.payments=Array.isArray(selectedEvent.payments)?selectedEvent.payments:[];
 $('detailTitle').textContent=selectedEvent.name;
 selectedEvent.families=Array.isArray(selectedEvent.families)?selectedEvent.families:[selectedEvent.organiserFamily||state.family.name];selectedEvent.participants=Array.isArray(selectedEvent.participants)?selectedEvent.participants:selectedEvent.families.map((family,i)=>({familyName:family,role:i===0?'Originator':'Participant'}));selectedEvent.status=selectedEvent.status||'active';
 const t=eventTotals(selectedEvent),currency=selectedEvent.currency||'EUR',participantRecords=eventParticipantRecords(selectedEvent),participants=eventParticipantNames(selectedEvent);
 const canManageOrigin=isFamilyAdmin()&&selectedEvent.organiserFamily===state.family.name;$('completeEvent').hidden=!canManageOrigin||selectedEvent.status==='completed';
 $('eventDetail').innerHTML=
  '<div class="event-detail-summary"><span class="event-role '+(eventFamilyRole(selectedEvent)==='Originator'?'originator':'participant')+'">'+esc(eventFamilyRole(selectedEvent))+'</span><span class="event-status">'+(selectedEvent.status==='completed'?'Completed':'Active')+'</span><p>'+esc(selectedEvent.date||'')+' · '+esc(currency)+'</p></div>'+
  '<h3>Participating families</h3><div class="event-participant-list">'+participantRecords.map((participant,i)=>'<div class="event-participant"><span class="participant-avatar">'+(i+1)+'</span><div><strong>'+esc(participant.familyName)+(participant.adminName?' / '+esc(participant.adminName):'')+'</strong><small>'+(participant.role==='Originator'||i===0?'Originating family · Administrator':'Participating family · Administrator')+'</small></div></div>').join('')+'</div>'+
  (canManageOrigin&&selectedEvent.inviteToken?'<div class="event-share-inline"><div><strong>Invite another family</strong><small>Only their current administrator can join.</small></div><button type="button" class="secondary" id="shareEventFromDetail">Copy link</button></div>':'')+
  '<p class="hint">Every expense has its own allocation, entered by the person recording it. No default split or pre-approval is applied.</p>'+
  '<p><b>Participating families:</b> '+participants.length+' · <b>Total expenses:</b> '+money(t.total,currency)+'</p>'+
  '<p><b>Total expenses:</b> '+money(t.total,currency)+'</p>'+
  '<div class="table-wrap"><table><thead><tr><th>Expense</th><th>Paid by</th><th>Allocation</th><th>Amount</th><th>Actions</th></tr></thead><tbody>'+
  (selectedEvent.expenses.map(x=>'<tr><td>'+esc(expenseDisplayDescription(x))+'</td><td>'+esc(x.paidBy)+'</td><td>'+selectedEvent.families.map(f=>esc(f)+': '+money((x.allocations&&x.allocations[f])||0,x.currency||currency)).join('<br>')+'</td><td>'+money(x.amount,x.currency||currency)+'</td><td class="row-actions"><button type="button" class="text-action" data-edit-event-expense="'+esc(x.id)+'">Edit</button><button type="button" class="text-action danger" data-delete-event-expense="'+esc(x.id)+'">Delete</button></td></tr>').join('')||'<tr><td colspan="5">No event expenses yet.</td></tr>')+
  '</tbody></table></div><h3>Family balances</h3><div class="table-wrap"><table><thead><tr><th>Family</th><th>Paid</th><th>Allocated</th><th>Received</th><th>Sent</th><th>Net</th></tr></thead><tbody>'+
  selectedEvent.families.map(f=>{const participant=participantRecords.find(p=>p.familyName===f);const adminName=participant&&participant.adminName||((f===selectedEvent.organiserFamily)?selectedEvent.organiserMember:'');const familyLabel=f+(adminName?' / '+adminName:'');return '<tr><td>'+esc(familyLabel)+'</td><td>'+money(t.paid[f]||0,currency)+'</td><td>'+money(t.allocation[f]||0,currency)+'</td><td>'+money(t.received[f]||0,currency)+'</td><td>'+money(t.sent[f]||0,currency)+'</td><td class="'+(t.net[f]>=0?'positive':'negative')+'">'+money(t.net[f]||0,currency)+'</td></tr>'}).join('')+
  '</tbody></table></div><h3>Recorded payments</h3><div class="table-wrap"><table><thead><tr><th>Date</th><th>From</th><th>To</th><th>Reference</th><th>Amount</th><th>Actions</th></tr></thead><tbody>'+
  (selectedEvent.payments.map(p=>'<tr><td>'+esc(p.date)+'</td><td>'+esc(p.fromFamily)+'</td><td>'+esc(p.toFamily)+'</td><td>'+esc(p.note||'—')+'</td><td>'+money(p.amount,p.currency||currency)+'</td><td class="row-actions"><button type="button" class="text-action" data-edit-event-payment="'+esc(p.id)+'">Edit</button><button type="button" class="text-action danger" data-delete-event-payment="'+esc(p.id)+'">Delete</button></td></tr>').join('')||'<tr><td colspan="6">No payments recorded yet.</td></tr>')+
  '</tbody></table></div><p class="hint">Net balance = expenses paid − allocated costs − payments received + payments sent. Positive means the family should receive money; negative means it owes money.</p>';
 $('eventDetailDialog').showModal();
 const shareButton=$('shareEventFromDetail');if(shareButton)shareButton.onclick=()=>openEventInvitation(selectedEvent);
}
$('eventDetail').addEventListener('click',event=>{
 const ee=event.target.closest('[data-edit-event-expense]'),de=event.target.closest('[data-delete-event-expense]'),ep=event.target.closest('[data-edit-event-payment]'),dp=event.target.closest('[data-delete-event-payment]');
 if(ee&&selectedEvent){const item=selectedEvent.expenses.find(x=>x.id===ee.dataset.editEventExpense);if(!item)return;editingEventExpenseId=item.id;const form=$('eventExpenseForm');clearReceiptScanner(form);form.reset();form.elements.eventId.value=selectedEvent.id;form.elements.description.value=item.description||'';form.elements.merchant.value=item.merchant||'';form.elements.amount.value=item.amount;form.elements.currency.value=item.currency||selectedEvent.currency||'EUR';form.elements.category.value=item.category||'Other';form.elements.categoryCustom.value='';form.elements.date.value=item.date||today();$('eventPaidBy').innerHTML='<option value="">Select participating family</option>'+selectedEvent.families.map(f=>'<option value="'+esc(f)+'">'+esc(f)+'</option>').join('');form.elements.paidBy.value=item.paidBy||'';form.elements.allocationMode.value=item.allocationMode||'fixed';renderExpenseAllocationRows();[...$('allocationRows').querySelectorAll('.allocation-input')].forEach((input,i)=>{const family=selectedEvent.families[i];input.value=item.allocationInputs&&item.allocationInputs[family]!==undefined?item.allocationInputs[family]:(item.allocationMode==='percentage'?Number(item.allocations&&item.allocations[family]||0)/Number(item.amount||1)*100:Number(item.allocations&&item.allocations[family]||0))});updateAllocationTotal();form.querySelector('.dialog-head h2').textContent='Edit shared-event expense';form.querySelector('[type="submit"]').textContent='Save changes';$('eventDetailDialog').close();$('eventExpenseDialog').showModal()}
 if(de&&selectedEvent){const item=selectedEvent.expenses.find(x=>x.id===de.dataset.deleteEventExpense);if(!item||!confirm('Delete “'+item.description+'”? Family balances and reports will be recalculated.'))return;selectedEvent.expenses=selectedEvent.expenses.filter(x=>x.id!==item.id);const id=selectedEvent.id;$('eventDetailDialog').close();save();openEvent(id)}
 if(ep&&selectedEvent){const item=selectedEvent.payments.find(x=>x.id===ep.dataset.editEventPayment);if(!item)return;editingEventPaymentId=item.id;const form=$('eventPaymentForm');form.reset();form.elements.eventId.value=selectedEvent.id;const opts='<option value="">Select family</option>'+selectedEvent.families.map(f=>'<option value="'+esc(f)+'">'+esc(f)+'</option>').join('');$('paymentFrom').innerHTML=opts;$('paymentTo').innerHTML=opts;form.elements.fromFamily.value=item.fromFamily||'';form.elements.toFamily.value=item.toFamily||'';form.elements.amount.value=item.amount;form.elements.date.value=item.date||today();form.elements.note.value=item.note||'';form.querySelector('.dialog-head h2').textContent='Edit payment';form.querySelector('[type="submit"]').textContent='Save changes';$('eventDetailDialog').close();$('eventPaymentDialog').showModal()}
 if(dp&&selectedEvent){const item=selectedEvent.payments.find(x=>x.id===dp.dataset.deleteEventPayment);if(!item||!confirm('Delete this payment of '+money(item.amount,item.currency||selectedEvent.currency)+'? Balances will be recalculated.'))return;selectedEvent.payments=selectedEvent.payments.filter(x=>x.id!==item.id);const id=selectedEvent.id;$('eventDetailDialog').close();save();openEvent(id)}
});
function renderExpenseAllocationRows(){
 const mode=$('allocationMode').value,container=$('allocationRows');
 if(!selectedEvent||!mode){container.innerHTML='<p class="hint">Choose percentage or fixed amount to enter each participating family\'s share.</p>';$('allocationTotal').textContent='';return}
 const symbol=mode==='percentage'?'%':(selectedEvent.currency||'EUR');
 container.innerHTML='<div class="allocation-grid"><div class="allocation-head"><span>Participating family</span><span>Share ('+esc(symbol)+')</span></div>'+selectedEvent.families.map((family,i)=>'<label class="allocation-row"><span>'+esc(family)+'</span><input class="allocation-input" data-family-index="'+i+'" type="number" min="0" step="0.01" required placeholder="Enter share"></label>').join('')+'</div>';
 $('allocationTotal').textContent=mode==='percentage'?'Enter shares totalling exactly 100%.':'Enter amounts totalling the full expense amount.';
 container.querySelectorAll('.allocation-input').forEach(input=>input.addEventListener('input',updateAllocationTotal));
}
function updateAllocationTotal(){
 const mode=$('allocationMode').value,inputs=[...document.querySelectorAll('.allocation-input')],values=inputs.map(x=>x.value===''?null:Number(x.value));
 if(values.some(x=>x===null||!Number.isFinite(x)||x<0)){$('allocationTotal').textContent='Complete every family share.';return}
 const total=values.reduce((a,b)=>a+b,0),amount=Number($('eventExpenseForm').elements.amount.value||0),target=mode==='percentage'?100:amount;
 $('allocationTotal').textContent='Entered total: '+(mode==='percentage'?total.toFixed(2)+'%':money(total,selectedEvent.currency||'EUR'))+' · '+(Math.abs(total-target)<0.011?'Total matches.':(mode==='percentage'?'Must equal 100%.':'Must equal the expense amount '+money(amount,selectedEvent.currency||'EUR')+'.'));
}
$('allocationMode').onchange=renderExpenseAllocationRows;
$('eventExpenseForm').elements.amount.addEventListener('input',updateAllocationTotal);
$('completeEvent').onclick=()=>{if(!selectedEvent||!isFamilyAdmin()||selectedEvent.organiserFamily!==state.family.name){alert('Only the originating family administrator can complete this event.');return}if(!confirm('Mark this event as completed? It will no longer count toward the three active-event limit.'))return;selectedEvent.status='completed';selectedEvent.completedAt=new Date().toISOString();save();$('eventDetailDialog').close()};
$('copyEventInvite').onclick=async()=>{const value=$('eventInviteUrl').value;try{await navigator.clipboard.writeText(value);$('eventInviteStatus').textContent='Invitation link copied. Share it with the other family administrator.'}catch(err){$('eventInviteUrl').focus();$('eventInviteUrl').select();$('eventInviteStatus').textContent='Select and copy the invitation link manually.'}};
$('addEventExpense').onclick=()=>{
 editingEventExpenseId=null;$('eventExpenseForm').reset();$('eventExpenseForm').querySelector('.dialog-head h2').textContent='Add event expense';$('eventExpenseForm').querySelector('[type="submit"]').textContent='Save event expense';$('eventExpenseForm').elements.eventId.value=selectedEvent.id;
 $('eventExpenseForm').elements.date.value=today();$('eventExpenseForm').elements.currency.value=selectedEvent.currency||state.preferences.defaultCurrency||'EUR';
 $('eventPaidBy').innerHTML='<option value="">Select participating family</option>'+selectedEvent.families.map(f=>'<option value="'+esc(f)+'">'+esc(f)+'</option>').join('');
 $('allocationMode').value='';renderExpenseAllocationRows();$('eventDetailDialog').close();$('eventExpenseDialog').showModal();
};
$('eventExpenseForm').onsubmit=e=>{
 e.preventDefault();const f=new FormData(e.target),ev=state.events.find(x=>x.id===f.get('eventId'));if(!ev)return;
 const amount=Number(f.get('amount')),currency=String(f.get('currency')||ev.currency||'EUR'),payer=String(f.get('paidBy')||''),mode=String(f.get('allocationMode')||'');
 if(!ev.families.includes(payer)){alert('Select one of the participating families as the payer.');return}
 if(!Number.isFinite(amount)||amount<=0){alert('Enter a valid expense amount.');return}
 if(!['percentage','fixed'].includes(mode)){alert('Choose how this expense will be allocated.');return}
 const inputs=[...$('allocationRows').querySelectorAll('.allocation-input')],values=inputs.map(x=>x.value===''?NaN:Number(x.value));
 if(values.length!==ev.families.length||values.some(v=>!Number.isFinite(v)||v<0)){alert('Enter a non-negative share for every participating family. Use 0 where a family has no share.');return}
 const enteredTotal=values.reduce((a,b)=>a+b,0),amountCents=Math.round(amount*100);
 if(mode==='percentage'&&Math.abs(enteredTotal-100)>0.01){alert('Percentage allocations must total exactly 100%. Current total: '+enteredTotal.toFixed(2)+'%.');return}
 let allocations={};
 if(mode==='percentage'){
  const cents=values.map(v=>Math.round(amountCents*v/100)),diff=amountCents-cents.reduce((a,b)=>a+b,0);
  let adjustIndex=values.findLastIndex(v=>v>0);if(adjustIndex<0)adjustIndex=cents.length-1;cents[adjustIndex]+=diff;
  ev.families.forEach((family,i)=>allocations[family]=cents[i]/100);
 }else{
  const cents=values.map(v=>Math.round(v*100));
  if(cents.reduce((a,b)=>a+b,0)!==amountCents){alert('Fixed allocations must equal the expense total of '+money(amount,currency)+'.');return}
  ev.families.forEach((family,i)=>allocations[family]=cents[i]/100);
 }
 const record={description:String(f.get('description')||'').trim(),amount,currency,paidBy:payer,category:resolveExpenseCategory(f),merchant:String(f.get('merchant')||'').trim(),date:f.get('date'),allocationMode:mode,allocationInputs:Object.fromEntries(ev.families.map((family,i)=>[family,values[i]])),allocations,updatedAt:new Date().toISOString()};if(!record.description){alert('Enter an expense description.');return}if(editingEventExpenseId){const index=ev.expenses.findIndex(x=>x.id===editingEventExpenseId);if(index<0){alert('This expense no longer exists.');return}ev.expenses[index]={...ev.expenses[index],...record}}else ev.expenses.push({id:crypto.randomUUID(),...record,enteredBy:currentMember().name,createdAt:new Date().toISOString()});
 editingEventExpenseId=null;e.target.reset();$('eventExpenseDialog').close();save();openEvent(ev.id);
};
$('addEventPayment').onclick=()=>{
 if(!selectedEvent)return;editingEventPaymentId=null;$('eventPaymentForm').reset();$('eventPaymentForm').querySelector('.dialog-head h2').textContent='Record event payment';$('eventPaymentForm').querySelector('[type="submit"]').textContent='Save payment';$('eventPaymentForm').elements.eventId.value=selectedEvent.id;$('eventPaymentForm').elements.date.value=today();
 const opts='<option value="">Select family</option>'+selectedEvent.families.map(f=>'<option value="'+esc(f)+'">'+esc(f)+'</option>').join('');
 $('paymentFrom').innerHTML=opts;$('paymentTo').innerHTML=opts;$('eventDetailDialog').close();$('eventPaymentDialog').showModal();
};
$('eventPaymentForm').onsubmit=e=>{
 e.preventDefault();const f=new FormData(e.target),ev=state.events.find(x=>x.id===f.get('eventId'));if(!ev)return;
 const from=String(f.get('fromFamily')||''),to=String(f.get('toFamily')||''),amount=Number(f.get('amount'));
 if(!ev.families.includes(from)||!ev.families.includes(to)||from===to){alert('Choose two different participating families.');return}
 if(!Number.isFinite(amount)||amount<=0){alert('Enter a valid payment amount.');return}
 ev.payments=Array.isArray(ev.payments)?ev.payments:[];
 const record={fromFamily:from,toFamily:to,amount,currency:ev.currency||'EUR',date:f.get('date'),note:String(f.get('note')||'').trim(),updatedAt:new Date().toISOString()};if(!record.date){alert('Select the payment date.');return}if(editingEventPaymentId){const index=ev.payments.findIndex(x=>x.id===editingEventPaymentId);if(index<0){alert('This payment no longer exists.');return}ev.payments[index]={...ev.payments[index],...record}}else ev.payments.push({id:crypto.randomUUID(),...record,enteredBy:currentMember().name,createdAt:new Date().toISOString()});
 editingEventPaymentId=null;e.target.reset();$('eventPaymentDialog').close();save();openEvent(ev.id);
};

$('currentProfile').onchange=()=>{state.family.currentUserId=$('currentProfile').value;save();$('inviteStatus').textContent='';$('transferStatus').textContent=''};
$('familyNameForm').onsubmit=e=>{e.preventDefault();if(!requireFamilyAdmin('change the family name'))return;const name=String(new FormData(e.target).get('familyName')||'').trim();if(!name){$('familyNameStatus').textContent='Enter a family name.';return}state.family.name=name;state.family.familyName=name;save();$('familyNameStatus').textContent='Family name saved. Member identities now use '+name+'/MemberName.'};
$('addMemberForm').onsubmit=e=>{e.preventDefault();if(!requireFamilyAdmin('add a family member'))return;const f=new FormData(e.target),name=String(f.get('name')||'').trim(),email=String(f.get('email')||'').trim().toLowerCase();if(!name||!email)return;if(state.family.members.some(m=>m.email&&m.email.toLowerCase()===email)){alert('That test email is already in this family.');return}state.family.members.push({id:crypto.randomUUID(),name,email,joinedAt:new Date().toISOString()});e.target.reset();save()};
$('createFamilyInvite').onclick=()=>{if(!requireFamilyAdmin('create a family invitation'))return;const token=crypto.randomUUID();state.family.invitations.push({token,createdBy:state.family.currentUserId,createdAt:new Date().toISOString(),status:'demo-only'});const demoUrl=location.origin+location.pathname+'#demo-family-invite='+token;$('inviteLink').value=demoUrl;$('inviteOutput').hidden=false;$('inviteStatus').textContent='Demo token created locally. It cannot authenticate or add a member on another device.';save()};
$('copyFamilyInvite').onclick=async()=>{if(!requireFamilyAdmin('share a family invitation'))return;try{await navigator.clipboard.writeText($('inviteLink').value);$('inviteStatus').textContent='Demo link copied. Remember: it is not a real cross-device invitation.'}catch{ $('inviteStatus').textContent='Copy was blocked by the browser. Select and copy the link manually.'}};
$('transferAdminForm').onsubmit=e=>{e.preventDefault();if(!requireFamilyAdmin('transfer administrator rights'))return;const f=new FormData(e.target),target=state.family.members.find(m=>m.id===f.get('newAdmin'));if(!target||target.id===state.family.adminUserId){alert('Select a different existing family member.');return}if(f.get('confirmTransfer')!=='on'){alert('Please confirm the transfer.');return}const from=currentMember();state.family.transferHistory.push({fromUserId:from.id,fromName:from.name,toUserId:target.id,toName:target.name,at:new Date().toISOString()});state.family.adminUserId=target.id;e.target.reset();save();$('transferStatus').textContent='Administrator responsibility transferred to '+target.name+'. You are now a normal member.'};

$('reportCurrency').onchange=()=>render();
const incomingInvite=new URLSearchParams(window.location.search).get('joinEvent');
if(incomingInvite){
 const cleanInviteUrl=new URL(window.location.href);cleanInviteUrl.searchParams.delete('joinEvent');window.history.replaceState({},document.title,cleanInviteUrl.toString());
 const invitedEvent=state.events.find(event=>event.inviteToken===incomingInvite);
 if(!invitedEvent)setTimeout(()=>alert('This invitation cannot be loaded on this device. The current GitHub Pages prototype stores event data in browser-local storage. Cross-device invitation acceptance requires the shared backend; no family has been added.'),250);
 else if(!isFamilyAdmin())setTimeout(()=>alert('Only the current family administrator can accept a shared-event invitation.'),250);
 else if(familyIsInEvent(invitedEvent))setTimeout(()=>alert('Your family is already participating in this event.'),250);
 else if(activeEventsForFamily().length>=3)setTimeout(()=>alert('Your family is already in 3 active events. A paid-plan upgrade for the event creator is required for a fourth participation.'),250);
 else{invitedEvent.families=Array.isArray(invitedEvent.families)?invitedEvent.families:[];invitedEvent.participants=Array.isArray(invitedEvent.participants)?invitedEvent.participants:[];invitedEvent.families.push(state.family.name);invitedEvent.participants.push({familyId:state.family.id,familyName:state.family.name,adminUserId:currentMember().id,adminName:currentMember().name,role:'Participant',joinedAt:new Date().toISOString()});save();setTimeout(()=>alert('Your family has joined '+invitedEvent.name+'. The registered family name and current administrator have been added.'),250)}
}
$('sharedReportCurrency').onchange=()=>render();
$('reportFrom').onchange=()=>render();
$('reportTo').onchange=()=>render();
$('clearReportDates').onclick=()=>{$('reportFrom').value='';$('reportTo').value='';render()};
$('reportMonth').onchange=()=>render();
const reportScope=$('reportScope');
$('reportPersonalGroupBy').value=state.preferences.reportPersonalGroupBy||'date';
$('reportSharedGroupBy').value=state.preferences.reportSharedGroupBy||'date';
$('reportPersonalGroupBy').onchange=()=>{state.preferences.reportPersonalGroupBy=$('reportPersonalGroupBy').value;save();render()};
$('reportSharedGroupBy').onchange=()=>{state.preferences.reportSharedGroupBy=$('reportSharedGroupBy').value;save();render()};
const applyReportScope=()=>{document.body.dataset.reportScope=reportScope.value||'shared'};reportScope.onchange=applyReportScope;applyReportScope();
const xmlEscape=value=>String(value??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
const columnName=n=>{let out='';for(;n>0;n=Math.floor((n-1)/26))out=String.fromCharCode(65+(n-1)%26)+out;return out};
const worksheetXml=rows=>'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'+rows.map((row,ri)=>'<row r="'+(ri+1)+'">'+row.map((value,ci)=>{const ref=columnName(ci+1)+(ri+1);if(typeof value==='number'&&Number.isFinite(value))return '<c r="'+ref+'"><v>'+value+'</v></c>';return '<c r="'+ref+'" t="inlineStr"><is><t xml:space="preserve">'+xmlEscape(value)+'</t></is></c>'}).join('')+'</row>').join('')+'</sheetData></worksheet>';
const crc32=data=>{let crc=0xffffffff;for(let i=0;i<data.length;i++){crc^=data[i];for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}return (crc^0xffffffff)>>>0};
const zipWorkbook=files=>{const enc=new TextEncoder(),locals=[],centrals=[];let offset=0;for(const file of files){const name=enc.encode(file.name),data=enc.encode(file.content),crc=crc32(data),local=new Uint8Array(30+name.length),lv=new DataView(local.buffer);lv.setUint32(0,0x04034b50,true);lv.setUint16(4,20,true);lv.setUint16(6,0x0800,true);lv.setUint16(8,0,true);lv.setUint16(10,0,true);lv.setUint16(12,33,true);lv.setUint32(14,crc,true);lv.setUint32(18,data.length,true);lv.setUint32(22,data.length,true);lv.setUint16(26,name.length,true);lv.setUint16(28,0,true);local.set(name,30);locals.push(local,data);const central=new Uint8Array(46+name.length),cv=new DataView(central.buffer);cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0x0800,true);cv.setUint16(10,0,true);cv.setUint16(12,0,true);cv.setUint16(14,33,true);cv.setUint32(16,crc,true);cv.setUint32(20,data.length,true);cv.setUint32(24,data.length,true);cv.setUint16(28,name.length,true);cv.setUint16(30,0,true);cv.setUint16(32,0,true);cv.setUint16(34,0,true);cv.setUint16(36,0,true);cv.setUint32(38,0,true);cv.setUint32(42,offset,true);central.set(name,46);centrals.push(central);offset+=local.length+data.length}const centralSize=centrals.reduce((n,x)=>n+x.length,0),end=new Uint8Array(22),ev=new DataView(end.buffer);ev.setUint32(0,0x06054b50,true);ev.setUint16(4,0,true);ev.setUint16(6,0,true);ev.setUint16(8,files.length,true);ev.setUint16(10,files.length,true);ev.setUint32(12,centralSize,true);ev.setUint32(16,offset,true);ev.setUint16(20,0,true);return new Blob([...locals,...centrals,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})};
const buildGroupedSheetRows=(items,mode,headers,mapper,shared=false)=>{const rows=[headers],groups=new Map();items.forEach(x=>{const label=reportGroupLabel(x,mode,shared);if(!groups.has(label))groups.set(label,[]);groups.get(label).push(x)});const ordered=[...groups.entries()].sort((a,b)=>mode==='date'||mode==='month'?String(b[1][0].date||'').localeCompare(String(a[1][0].date||'')):a[0].localeCompare(b[0],undefined,{sensitivity:'base'}));ordered.forEach(([label,group])=>{rows.push([label]);group.sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))).forEach(x=>rows.push(mapper(x)))});return rows};
$('exportReportExcel').onclick=()=>{
 const scope=$('reportScope').value,from=$('reportFrom').value,to=$('reportTo').value,personalCurrency=$('reportCurrency').value,sharedCurrency=$('sharedReportCurrency').value,personalMode=$('reportPersonalGroupBy').value||'date',sharedMode=$('reportSharedGroupBy').value||'date';
 const personal=state.personal.filter(x=>(!from||x.date>=from)&&(!to||x.date<=to)&&(personalCurrency==='ALL'||(x.currency||state.preferences.defaultCurrency||'EUR')===personalCurrency)&&($('reportMonth').value==='ALL'||(x.date||'').slice(0,7)===$('reportMonth').value));
 const selectedExportIds=Array.isArray(state.preferences.sharedReportEventIds)?state.preferences.sharedReportEventIds:null;
 const events=state.events.filter(e=>!selectedExportIds||selectedExportIds.includes(e.id)).map(e=>({...e,expenses:(e.expenses||[]).filter(x=>(!from||x.date>=from)&&(!to||x.date<=to)&&(sharedCurrency==='ALL'||(x.currency||e.currency||'EUR')===sharedCurrency)),payments:(e.payments||[]).filter(x=>(!from||x.date>=from)&&(!to||x.date<=to)&&(sharedCurrency==='ALL'||(x.currency||e.currency||'EUR')===sharedCurrency))}));
 const personalGroups=new Map();
 personal.forEach(x=>{const currency=x.currency||state.preferences.defaultCurrency||'EUR',category=String(x.category||'Other').trim()||'Other',key=currency+'|'+category;if(!personalGroups.has(key))personalGroups.set(key,{currency,category,total:0,count:0});const row=personalGroups.get(key);row.total+=Number(x.amount)||0;row.count++});
 const personalTotalsByCurrency=new Map();personalGroups.forEach(x=>personalTotalsByCurrency.set(x.currency,(personalTotalsByCurrency.get(x.currency)||0)+x.total));
 const personalCategoryRows=[['CATEGORY SUMMARY'],['Category','Currency','Entries','Share of currency total','Total'],...[...personalGroups.values()].sort((a,b)=>a.currency.localeCompare(b.currency)||b.total-a.total).map(x=>[x.category,x.currency,x.count,personalTotalsByCurrency.get(x.currency)?((x.total/personalTotalsByCurrency.get(x.currency))*100).toFixed(1)+'%':'0.0%',x.total])];
 const cashFlowPersonal=state.personal.filter(x=>(!from||x.date>=from)&&(!to||x.date<=to)&&(personalCurrency==='ALL'||(x.currency||state.preferences.defaultCurrency||'EUR')===personalCurrency));
 const cashFlowCurrencies=personalCurrency==='ALL'?[...new Set(cashFlowPersonal.map(x=>x.currency||state.preferences.defaultCurrency||'EUR'))].sort():[personalCurrency];if(!cashFlowCurrencies.length)cashFlowCurrencies.push(state.preferences.defaultCurrency||'EUR');
 const cashFlowYears=[...new Set(cashFlowPersonal.map(x=>String(x.date||'').slice(0,4)).filter(y=>/^\d{4}$/.test(y)))].sort();if(!cashFlowYears.length)cashFlowYears.push(String(new Date().getFullYear()));
 const cashFlowMonths=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'],personalCashFlowRows=[];
 cashFlowYears.forEach(year=>cashFlowCurrencies.forEach(cur=>{const cats=Array.from($('expenseForm').elements.category.options).map(o=>o.value||o.textContent.trim()).filter(Boolean),matrix=cats.map(category=>{const values=Array.from({length:12},(_,i)=>cashFlowPersonal.filter(x=>(x.currency||state.preferences.defaultCurrency||'EUR')===cur&&String(x.date||'').slice(0,4)===year&&Number(String(x.date||'').slice(5,7))===i+1&&(String(x.category||'Other').trim()||'Other')===category).reduce((sum,x)=>sum+(Number(x.amount)||0),0));return {category,values,total:values.reduce((sum,v)=>sum+v,0)}}),monthly=Array.from({length:12},(_,i)=>matrix.reduce((sum,row)=>sum+row.values[i],0));personalCashFlowRows.push([],['ANNUAL EXPENSE CASH FLOW',year,cur],['Type','Category',...cashFlowMonths,'Total'],...matrix.map(row=>['Expense',row.category,...row.values,row.total]),['','TOTAL MONTHLY EXPENSE OUTFLOW',...monthly,monthly.reduce((sum,v)=>sum+v,0)])}));
 const personalRows=buildGroupedSheetRows(personal,personalMode,['Group','Date','Description','Category','Paid by','Currency','Amount'],x=>[reportGroupLabel(x,personalMode,false),x.date||'',expenseDisplayDescription(x),x.category||'Other',payerDisplayName(x),x.currency||state.preferences.defaultCurrency||'EUR',Number(x.amount)||0]);
 const sharedRecords=events.flatMap(e=>[...(e.expenses||[]).map(x=>({...x,eventName:e.name,recordType:'Expense',description:expenseDisplayDescription(x),category:x.category||'Other',paidBy:x.paidBy||'Unassigned',toFamily:'',recordCurrency:x.currency||e.currency||'EUR'})),...(e.payments||[]).map(x=>({...x,eventName:e.name,recordType:'Payment',description:x.note||'',category:'Payment',paidBy:x.fromFamily||'Unassigned',toFamily:x.toFamily||'Unassigned',recordCurrency:x.currency||e.currency||'EUR',amount:Number(x.amount)||0}))]);
 const sharedRows=buildGroupedSheetRows(sharedRecords,sharedMode,['Group','Date','Event','Record type','Description / Reference','Category','From / Paid by','To family','Currency','Amount'],x=>[reportGroupLabel(x,sharedMode,true),x.date||'',x.eventName||'',x.recordType||'Expense',expenseDisplayDescription(x),x.category||'Other',x.paidBy||'Unassigned',x.toFamily||'',x.recordCurrency||'EUR',Number(x.amount)||0],true);
 const familyLedgerExport=[];
 events.forEach(e=>{const families=e.families||[],curOf=x=>x.currency||e.currency||'EUR';(e.expenses||[]).forEach(x=>{const amount=Number(x.amount)||0,alloc={};if(x.allocations&&typeof x.allocations==='object')Object.entries(x.allocations).forEach(([f,v])=>alloc[f]=Number(v)||0);else if(families.length){const pct=Number(x.split??e.share??50)/100;alloc[families[0]]=amount*pct;if(families[1])alloc[families[1]]=amount*(1-pct)}families.forEach(f=>{const paid=f===x.paidBy?amount:0,share=Number(alloc[f]||0);familyLedgerExport.push({date:x.date||'',event:e.name||'',family:f,type:'Expense',category:x.category||'Other',reference:expenseDisplayDescription(x),from:x.paidBy||'Unassigned',to:'',paid,share,sent:0,received:0,net:paid-share,currency:curOf(x)})})});(e.payments||[]).forEach(x=>{const amount=Number(x.amount)||0;[x.fromFamily,x.toFamily].filter((f,i,arr)=>f&&arr.indexOf(f)===i).forEach(f=>{const sender=f===x.fromFamily,receiver=f===x.toFamily;familyLedgerExport.push({date:x.date||'',event:e.name||'',family:f,type:'Payment',category:'Payment',reference:x.note||'Settlement payment',from:x.fromFamily||'',to:x.toFamily||'',paid:0,share:0,sent:sender?amount:0,received:receiver?amount:0,net:(receiver?amount:0)-(sender?amount:0),currency:curOf(x)})})})});
 const familyLedgerRows=[];[...new Set(familyLedgerExport.map(x=>x.family))].sort((a,b)=>a.localeCompare(b)).forEach(family=>{familyLedgerRows.push([],['FAMILY',family],['Date','Event','Entry type','Category / reference','Paid by / from','To family','Expense paid','Expense share','Payment sent','Payment received','Net change']);const rows=familyLedgerExport.filter(x=>x.family===family).sort((a,b)=>String(a.date).localeCompare(String(b.date))||a.event.localeCompare(b.event));[...new Set(rows.map(x=>x.date||'Undated'))].forEach(date=>{familyLedgerRows.push(['DATE',date]);rows.filter(x=>(x.date||'Undated')===date).forEach(x=>familyLedgerRows.push([x.date,x.event,x.type,x.category+(x.reference?' · '+x.reference:''),x.from,x.to,x.paid,x.share,x.sent,x.received,x.net]))})});
 const settlementInstructionRows=[[],['SETTLEMENT INSTRUCTIONS · WHO OWES WHOM'],['Event','Currency','Paying family','Receiving family','Amount to settle']];
 events.forEach(e=>{const currencies=[...new Set([...(e.expenses||[]).map(x=>x.currency||e.currency||'EUR'),...(e.payments||[]).map(x=>x.currency||e.currency||'EUR')])];currencies.forEach(cur=>{const ex=(e.expenses||[]).filter(x=>(x.currency||e.currency||'EUR')===cur),pay=(e.payments||[]).filter(x=>(x.currency||e.currency||'EUR')===cur);if(!ex.length&&!pay.length)return;const t=eventTotals({...e,expenses:ex,payments:pay}),debtors=(e.families||[]).map(f=>({family:f,amount:Math.max(0,-Number(t.net[f]||0))})).filter(x=>x.amount>0.005),creditors=(e.families||[]).map(f=>({family:f,amount:Math.max(0,Number(t.net[f]||0))})).filter(x=>x.amount>0.005);let di=0,ci=0;while(di<debtors.length&&ci<creditors.length){const amount=Math.min(debtors[di].amount,creditors[ci].amount);if(amount>0.005)settlementInstructionRows.push([e.name,cur,debtors[di].family,creditors[ci].family,amount]);debtors[di].amount-=amount;creditors[ci].amount-=amount;if(debtors[di].amount<0.005)di++;if(creditors[ci].amount<0.005)ci++}})});
 const files=[];
 if(scope!=='shared')files.push({name:'xl/worksheets/sheet'+(files.length+1)+'.xml',content:worksheetXml([['PERSONAL EXPENSE STATEMENT'],['Generated',new Date().toLocaleString()],['Reporting period',from||'Beginning'] ,['To',to||'Current'],[],...personalCashFlowRows,[],...personalCategoryRows,[],['TRANSACTION DETAILS'],['Grouping',personalMode],...personalRows])});
 if(scope!=='personal'){
  const balanceSheetRows=[[],['FAMILY BALANCE SHEET'],['Net position = expenses paid − expense share − payments received + payments sent'],['Event','Currency','Participating family','Expenses paid','Expense share','Payments sent','Payments received','Net position','Status']];
  events.forEach(e=>{
   const currencies=[...new Set([...(e.expenses||[]).map(x=>x.currency||e.currency||'EUR'),...(e.payments||[]).map(x=>x.currency||e.currency||'EUR')])];
   currencies.forEach(cur=>{
    const ex=(e.expenses||[]).filter(x=>(x.currency||e.currency||'EUR')===cur),pay=(e.payments||[]).filter(x=>(x.currency||e.currency||'EUR')===cur);
    if(!ex.length&&!pay.length)return;
    const t=eventTotals({...e,expenses:ex,payments:pay});
    (e.families||[]).forEach(f=>{const net=Number(t.net[f]||0),status=Math.abs(net)<0.005?'Settled':net>0?'Receivable':'Payable';balanceSheetRows.push([e.name,cur,f,t.paid[f]||0,t.allocation[f]||0,t.sent[f]||0,t.received[f]||0,net,status])});
   });
  });
  const sharedRegister=[[],['TRANSACTION REGISTER'],['Group','Date','Event','Record type','Description / Reference','Category','From / Paid by','To family','Currency','Amount'],...sharedRows];
  files.push({name:'xl/worksheets/sheet'+(files.length+1)+'.xml',content:worksheetXml([['SHARED EVENT FINANCIAL STATEMENT'],['Generated',new Date().toLocaleString()],...balanceSheetRows,...settlementInstructionRows,[],['FAMILY ACTIVITY LEDGER · DATEWISE'],...familyLedgerRows,...sharedRegister])});
 }
 const sheetNames=scope==='combined'?['Personal Expenses','Shared Events']:scope==='personal'?['Personal Expenses']:['Shared Events'];
 const contentTypes='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'+files.map(f=>'<Override PartName="/'+f.name+'" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>';
 const workbook='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'+sheetNames.map((name,i)=>'<sheet name="'+xmlEscape(name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>';
 const workbookRels='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+sheetNames.map((_,i)=>'<Relationship Id="rId'+(i+1)+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join('')+'</Relationships>';
 const rootRels='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
 const blob=zipWorkbook([{name:'[Content_Types].xml',content:contentTypes},{name:'_rels/.rels',content:rootRels},{name:'xl/workbook.xml',content:workbook},{name:'xl/_rels/workbook.xml.rels',content:workbookRels},...files]),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='TrackAndShare-'+scope+'-report.xlsx';document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
function reportPeriodLabel(){
 const from=$('reportFrom').value,to=$('reportTo').value;
 const fmt=value=>value?new Date(value+'T00:00:00').toLocaleDateString(undefined,{day:'2-digit',month:'2-digit',year:'numeric'}):'';
 if(from&&to)return fmt(from)+' to '+fmt(to);
 if(from)return 'From '+fmt(from);
 if(to)return 'Up to '+fmt(to);
 return 'All dates';
}
function reportPrintMetadata(){
 const personalGroup=$('reportPersonalGroupBy').selectedOptions[0]?.textContent||'Date';
 const personalCurrency=$('reportCurrency').value==='ALL'?'All currencies':$('reportCurrency').value;
 const sharedGroup=$('reportSharedGroupBy').selectedOptions[0]?.textContent||'Date';
 const sharedCurrency=$('sharedReportCurrency').value==='ALL'?'All currencies':$('sharedReportCurrency').value;
 const period=reportPeriodLabel(),month=$('reportMonth').selectedOptions[0]?.textContent||'All months';
 $('personalReportPrintMeta').textContent='Period: '+period+'  ·  Group: '+personalGroup+'  ·  Currency: '+personalCurrency+'  ·  Month: '+month;
 const selectedIds=Array.isArray(state.preferences.sharedReportEventIds)?state.preferences.sharedReportEventIds:state.events.map(e=>e.id);const eventNames=state.events.filter(e=>selectedIds.includes(e.id)).map(e=>e.name);$('sharedReportPrintMeta').textContent='Period: '+period+'  ·  Events: '+(eventNames.length?eventNames.join(', '):'None selected')+'  ·  Group: '+sharedGroup+'  ·  Currency: '+sharedCurrency;
}
const cleanupReportPrint=()=>{
 document.body.classList.remove('printing-report','report-scope-personal','report-scope-shared','report-scope-combined');
};
$('printReport').onclick=()=>{
 const scope=$('reportScope').value||'shared';
 render();
 reportPrintMetadata();
 document.body.classList.remove('report-scope-personal','report-scope-shared','report-scope-combined');
 document.body.classList.add('printing-report','report-scope-'+scope);
 window.addEventListener('afterprint',cleanupReportPrint,{once:true});
 // Do not use a short timeout to remove print mode: Chrome's print preview can remain open.
 requestAnimationFrame(()=>window.print());
};
window.addEventListener('beforeprint',()=>{
 render();
 reportPrintMetadata();
});
window.addEventListener('afterprint',cleanupReportPrint);
// Local-only two-family report fixture. It creates a separate event and never alters a real event.
const DEMO_SHARED_EVENT_ID='trackandshare-demo-two-family-report';
const DEMO_LEGACY_EXPENSE_ID='demo-report-expense';
const DEMO_LEGACY_PAYMENT_ID='demo-report-payment';
function createDemoSharedEvent(){
 if(!new URLSearchParams(location.search).has('devtools'))return;
 const origin=state.family.name,second='Family2/Demo Admin',currency=state.preferences.defaultCurrency||'EUR',date=today();
 if(origin===second){$('demoSharedEventStatus').textContent='Rename your own family before creating the sample event.';return}
 state.events=state.events.filter(e=>e.id!==DEMO_SHARED_EVENT_ID);
 state.events.push({
  id:DEMO_SHARED_EVENT_ID,name:'DEMO — Two-family settlement',date,currency,
  organiserFamily:origin,organiserFamilyId:state.family.id,organiserMember:currentMember().name,organiserAdminUserId:currentMember().id,
  families:[origin,second],
  participants:[
   {familyId:state.family.id,familyName:origin,adminUserId:currentMember().id,adminName:currentMember().name,role:'Originator',joinedAt:new Date().toISOString()},
   {familyId:'demo-family-2',familyName:second,adminUserId:'demo-admin-2',adminName:'Demo Admin',role:'Participant',joinedAt:new Date().toISOString()}
  ],
  inviteToken:'',status:'active',createdAt:new Date().toISOString(),
  expenses:[{id:'demo-two-family-expense',date,description:'DEMO — Shared transport',category:'Transport',amount:100,currency,paidBy:origin,allocationMode:'fixed',allocationInputs:{[origin]:50,[second]:50},allocations:{[origin]:50,[second]:50},enteredBy:currentMember().name}],
  payments:[{id:'demo-two-family-payment',date,amount:20,currency,fromFamily:second,toFamily:origin,note:'DEMO — Partial settlement',enteredBy:currentMember().name}]
 });
 save();
 show('events');
 $('demoSharedEventStatus').textContent='Sample event created separately. Open Shared events → View event. The report should show both families and a '+money(30,currency)+' receivable for '+origin+'.';
}
function removeDemoSharedEventData(){
 if(!new URLSearchParams(location.search).has('devtools'))return;
 const demoFamily='Family2/Demo Admin';
 state.events=state.events.filter(e=>e.id!==DEMO_SHARED_EVENT_ID);
 state.events.forEach(e=>{
  e.expenses=(e.expenses||[]).filter(x=>![DEMO_LEGACY_EXPENSE_ID,'demo-two-family-expense'].includes(x.id));
  e.payments=(e.payments||[]).filter(x=>![DEMO_LEGACY_PAYMENT_ID,'demo-two-family-payment'].includes(x.id));
  if(Array.isArray(e.families))e.families=e.families.filter(f=>f!==demoFamily);
  if(Array.isArray(e.participants))e.participants=e.participants.filter(p=>p.familyName!==demoFamily&&p.familyId!=='demo-family-2');
  (e.expenses||[]).forEach(x=>{if(x.allocations&&typeof x.allocations==='object')delete x.allocations[demoFamily];if(x.allocationInputs&&typeof x.allocationInputs==='object')delete x.allocationInputs[demoFamily]});
 });
 save();
 $('demoSharedEventStatus').textContent='Removed the sample event and the exact demo-only records previously added by the test script. Other event records were left unchanged.';
}
if(new URLSearchParams(location.search).has('devtools')){
 $('demoSharedEventTools').hidden=false;
 $('createDemoSharedEvent').onclick=createDemoSharedEvent;
 $('removeDemoSharedEvent').onclick=removeDemoSharedEventData;
}

let deferredPrompt;window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredPrompt=e;$('installBtn').hidden=false});$('installBtn').onclick=async()=>{if(deferredPrompt){deferredPrompt.prompt();await deferredPrompt.userChoice;deferredPrompt=null;$('installBtn').hidden=true}else alert('On iPhone: open in Safari, tap Share, then Add to Home Screen.');};
if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(console.error));

// Currency preferences and cached/manual exchange-rate helper.
const currencyKey=(from,to)=>`${from}_${to}`;
function setRateStatus(message){$('rateStatus').textContent=message}
function showConverted(rate,source,updated){const from=$('rateFrom').value,to=$('rateTo').value,amount=Number($('convertAmount').value||0);$('convertedAmount').textContent=money(amount*rate,to);$('rateDetails').textContent=`1 ${from} = ${Number(rate).toFixed(6)} ${to} · ${source} · ${updated}`}
async function refreshOnlineRate(){const from=$('rateFrom').value,to=$('rateTo').value;if(from===to){showConverted(1,'Identity rate','Not required');setRateStatus('Same currency selected.');return}setRateStatus('Connecting to exchange-rate service…');try{const url=`https://api.frankfurter.app/latest?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;const response=await fetch(url,{cache:'no-store'});if(!response.ok)throw new Error(`Rate service returned ${response.status}`);const data=await response.json();const rate=Number(data.rates?.[to]);if(!Number.isFinite(rate)||rate<=0)throw new Error('No valid rate returned');const saved={rate,from,to,source:'Online · Frankfurter',retrievedAt:new Date().toISOString(),referenceDate:data.date||new Date().toISOString().slice(0,10)};state.rateCache[currencyKey(from,to)]=saved;save();$('manualRate').value=rate;showConverted(rate,'Online rate',saved.referenceDate);setRateStatus(`Online rate retrieved. Reference date: ${saved.referenceDate}. The provider may publish rates on business days rather than continuously.`)}catch(err){const cached=state.rateCache[currencyKey(from,to)];if(cached){showConverted(cached.rate,'Cached — may be outdated',`${cached.referenceDate} (retrieved ${new Date(cached.retrievedAt).toLocaleString()})`);setRateStatus(`Could not refresh online. Using last saved rate. ${err.message}`)}else setRateStatus(`No online rate and no cached rate available. Enter a manual rate. ${err.message}`)}}
$('defaultCurrency').value=state.preferences.defaultCurrency||'EUR';
// Persist and apply appearance changes immediately. The selected theme is device-local.
refreshCategoryOptions();setupReceiptScanner('expenseForm');setupReceiptScanner('eventExpenseForm');['expenseDialog','eventExpenseDialog'].forEach(id=>{const dialog=$(id);if(dialog)dialog.addEventListener('close',()=>clearReceiptScanner(dialog.querySelector('form')))});$('themeSelect').value=state.preferences.theme||'ocean';
$('themeSelect').addEventListener('change',()=>{
 state.preferences.theme=$('themeSelect').value;
 applyTheme();
 save();
});
// Group headings are derived from the selected dimension, then the grouped
// history is rebuilt immediately without changing or rewriting any expenses.
$('expenseGroupBy').value=String(state.preferences.expenseGroupBy||'date').toLowerCase();
$('expenseGroupBy').addEventListener('change',()=>{
 const selected=String($('expenseGroupBy').value||'date').toLowerCase();
 state.preferences.expenseGroupBy=['date','month','category','person'].includes(selected)?selected:'date';
 save();
});
$('saveCurrencyPreference').onclick=()=>{state.preferences.defaultCurrency=$('defaultCurrency').value;save();setRateStatus(`Personal default currency saved: ${state.preferences.defaultCurrency}. Existing expenses are unchanged.`)};
$('refreshRate').onclick=refreshOnlineRate;
$('useManualRate').onclick=()=>{const from=$('rateFrom').value,to=$('rateTo').value,rate=Number($('manualRate').value);if(from===to){showConverted(1,'Identity rate','Not required');return}if(!Number.isFinite(rate)||rate<=0){setRateStatus('Enter a valid positive manual exchange rate.');return}const saved={rate,from,to,source:'Manual',retrievedAt:new Date().toISOString(),referenceDate:'User supplied'};state.rateCache[currencyKey(from,to)]=saved;save();showConverted(rate,'Manual rate',new Date(saved.retrievedAt).toLocaleString());setRateStatus('Manual rate saved on this device. It is not independently verified.')};
$('convertAmount').addEventListener('input',()=>{const from=$('rateFrom').value,to=$('rateTo').value,c=state.rateCache[currencyKey(from,to)];if(from===to)showConverted(1,'Identity rate','Not required');else if(c)showConverted(c.rate,c.source,c.referenceDate)});
$('rateFrom').addEventListener('change',()=>{const c=state.rateCache[currencyKey($('rateFrom').value,$('rateTo').value)];if(c){$('manualRate').value=c.rate;showConverted(c.rate,c.source,c.referenceDate)}else setRateStatus('No saved rate for this currency pair. Refresh online or enter a manual rate.')});
$('rateTo').addEventListener('change',()=>{const c=state.rateCache[currencyKey($('rateFrom').value,$('rateTo').value)];if(c){$('manualRate').value=c.rate;showConverted(c.rate,c.source,c.referenceDate)}else setRateStatus('No saved rate for this currency pair. Refresh online or enter a manual rate.')});
if($('rateFrom').value===$('rateTo').value)showConverted(1,'Identity rate','Not required');

render();
