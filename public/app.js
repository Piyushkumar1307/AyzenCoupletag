const $=id=>document.getElementById(id);
const service='7b8a0001-6a21-4d5f-9e11-123456789001',char='7b8a0002-6a21-4d5f-9e11-123456789001';
const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
let state,device,channel,pin='',busy=false,last='',timer,cleared=false,revision=0;
let entry='create',invite='',submitting=false;

function icon(kind){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 const use=document.createElementNS(svg.namespaceURI,'use');
 use.setAttribute('href','#icon-'+kind);
 svg.setAttribute('aria-hidden','true');
 svg.append(use);
 return svg;
}
function notice(text,kind){
 const box=$('status');
 (document.querySelector('dialog[open]')||document.querySelector('main')).append(box);
 box.textContent=text;
 if(kind)box.prepend(icon(kind));
 clearTimeout(timer);
 timer=setTimeout(()=>box.textContent='',3800);
}
function report(error){
 if(error.name==='AbortError')return;
 const message=error instanceof TypeError?'Couldn’t connect. Check your connection and try again.':error.message;
 if(!$('login').hidden&&!document.querySelector('dialog[open]'))$('loginError').textContent=message;
 else notice(message);
}
function action(id,fn,event='onclick'){
 const el=$(id);
 el[event]=async e=>{
  e.preventDefault();
  const button=event==='onclick'?el:e.submitter||el.querySelector('button');
  if(button.disabled)return;
  button.disabled=true;
  $('loginError').textContent='';
  try{await fn()}catch(error){report(error)}
  finally{button.disabled=false}
 };
}
const click=(id,fn)=>action(id,fn);
const submit=(id,fn)=>action(id,fn,'onsubmit');
async function api(path,data={}){
 const headers={'Content-Type':'application/json'};
 if(state?.account)headers['X-Ayzen-Account']=state.account;
 const r=await fetch('/'+path,{method:'POST',headers,body:JSON.stringify(data)});
 if(!r.headers.get('content-type')?.includes('application/json'))throw Error('Please try again in a moment.');
 const v=await r.json();
 if((r.status===401||r.status===409)&&state?.role)reset();
 if(!r.ok)throw Object.assign(Error(v.error),{status:r.status});
 return v;
}
function reset(){
 if(device?.gatt.connected)device.gatt.disconnect();
 sessionStorage.removeItem('ayzen-key');
 location.replace(location.pathname);
}
function openDialog(id){
 $('status').textContent='';
 $(id).showModal();
}
for(const button of document.querySelectorAll('.close')){
 button.onclick=()=>button.closest('dialog').close();
}
for(const dialog of document.querySelectorAll('dialog')){
 dialog.onclose=()=>{
  $('key').value='';
  if(dialog.contains($('status')))$('status').textContent='';
 };
}
function clearInvite(){
 invite='';
 if(location.hash)history.replaceState(null,'',location.pathname);
}
function welcome(mode='create',name=''){
 entry=mode;
 const manual=mode==='code',fromLink=mode==='link',pending=state?.pending;
 $('loading').hidden=$('connect').hidden=true;
 $('welcome').hidden=false;
 $('intro').textContent=mode==='create'?'JUST THE TWO OF YOU':'A LITTLE INVITATION';
 $('title').textContent=fromLink?'Join '+name:manual?'Join your partner':'Let’s start with you';
 $('hint').textContent=fromLink?name+' invited you to share a mailbox.':manual?'Use the code your partner sent you.':'Make a link to share with your partner.';
 $('codeField').hidden=!manual;
 $('partnerCode').required=manual;
 $('start').textContent=mode==='create'?'Create invite':'Join mailbox';
 $('switch').textContent=mode==='create'?'I have an invite code':pending?'Back to my invite':'Create my own invite';
 $('recover').hidden=!!pending||fromLink;
 if(pending)$('myName').value=state.name;
}
click('switch',()=>{
 clearInvite();
 if(entry==='create')welcome('code');
 else if(state?.pending)showPending();
 else welcome();
});
function showPending(){
 entry='waiting';
 $('loading').hidden=$('welcome').hidden=$('recover').hidden=true;
 $('connect').hidden=false;
 $('greeting').textContent=state.code?'Invite your partner':'Let’s try again';
 $('activeInvite').hidden=!state.code;
 $('renewal').hidden=!!state.code;
 if(!state.code)return;
 $('code').textContent=state.code.slice(0,5)+'-'+state.code.slice(5);
 $('validity').textContent='One use · Expires '+new Date(+state.expires).toLocaleString([], {weekday:'short',hour:'numeric',minute:'2-digit'});
 $('share').textContent=navigator.share?'Share invite':'Copy invite link';
 $('copy').hidden=!navigator.share;
}
submit('begin',async()=>{
 const name=$('myName').value.trim(),code=entry==='code'?$('partnerCode').value.trim():invite;
 if(!name)throw Error('Enter your name first.');
 submitting=true;
 ++revision;
 try{
  if(entry!=='create')await api('invite',{code});
  if(!state?.pending)state=await api('start',{name,zone});
  if(entry==='create')return showPending();
  await api('join',{name,code,zone});
  clearInvite();
  await refresh();
 }finally{submitting=false}
});
const inviteUrl=()=>location.origin+location.pathname+'#join='+state.code;
async function copy(text,message){
 try{await navigator.clipboard.writeText(text);notice(message)}
 catch{prompt('Select and copy this text',text)}
}
const copyInvite=()=>copy(inviteUrl(),'Link copied. Send it to your partner.');
click('share',async()=>{
 if(navigator.share)await navigator.share({title:'Ayzen Letters',text:state.name+' invited you to share a mailbox.',url:inviteUrl()});
 else await copyInvite();
});
click('copy',copyInvite);
click('code',()=>copy($('code').textContent,'Invite code copied'));
click('joinInstead',()=>welcome('code'));
click('renew',async()=>{state=await api('start',{name:state.name,zone});showPending()});
click('cancel',async()=>{
 if(state.code&&!confirm('Cancel this invite? The link will stop working.'))return;
 await api('cancel');reset();
});
click('recover',()=>openDialog('restore'));
submit('access',async()=>{
 await api('restore',{key:$('key').value.trim()});
 $('restore').close();
 clearInvite();
 await refresh();
});
click('copyKey',async()=>copy((await api('backup')).key,'Backup copied. Save it privately.'));
click('logout',async()=>{
 if(!confirm('You’ll need your backup to return. Sign out?'))return;
 await api('logout');reset();
});
click('erase',async()=>{
 if(prompt('Permanently delete the mailbox for both of you? Type DELETE to confirm.')==='DELETE'){
  await api('erase',{confirm:'DELETE'});reset();
 }
});

for(const id of ['myZone','theirZone']){
 for(const z of new Set([zone,'Asia/Kolkata','UTC',...Intl.supportedValuesOf('timeZone')]))$(id).add(new Option(z.replaceAll('_',' '),z));
}
function dates(p,zone){
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:zone}).format(new Date());
 const diff=x=>Math.round((Date.parse(x)-Date.parse(today))/86400000);
 return [p.start&&diff(p.start)<=0?-diff(p.start):-1,p.meet&&diff(p.meet)>=0?diff(p.meet):-1];
}
function packet(){
 const {profile:p,role:r,latest:m}=state,o=r==='a'?'b':'a';
 const clock=z=>new Date().toLocaleTimeString('en-GB',{timeZone:z,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 const [days,left]=dates(p,p['z'+r]);
 return {me:p[r],love:p[o],kind:m?.kind||'letter',msg:m?.body||'Waiting for your first letter',id:m?.id.slice(0,16)||'',days,left,t:clock(p['z'+r]),u:clock(p['z'+o]),fx:p.mood};
}
async function refresh(){
 const id=++revision;
 const next=await api('state');
 if(id!==revision)return;
 if(next.welcome||(!state?.pending&&state?.role&&next.pending))return reset();
 if(next.pending){
  state=next;
  if(entry==='waiting')showPending();
  return;
 }
 render(next);
 if(channel&&!cleared)await sync();
}
function render(next){
 const previous=state;
 state=next;
 const x=packet();
 if(!previous?.role){
  clearInvite();
  $('login').hidden=true;
  $('desk').hidden=$('tools').hidden=false;
  document.body.classList.add('paired');
  $('myName').value=$('partnerCode').value='';
  if(previous?.pending)notice('You’re together!','hug');
 }
 $('me').textContent=x.me;
 $('love').textContent=x.love;
 $('to').textContent='Dear '+x.love+',';
 const days=x.days>=0?x.days+' day'+(x.days===1?'':'s')+' together':'';
 const visit=x.left===0?'Together today!':x.left>0?x.left+' day'+(x.left===1?'':'s')+' to go':'';
 $('dates').textContent=([days,visit].filter(Boolean).join(' · ')||'Just us').toUpperCase();
 $('clocks').textContent=x.t===x.u?'':'You '+x.t+'  ·  '+x.love+' '+x.u;
 $('tagTimes').textContent=x.t+'  /  '+x.u;
 $('preview').textContent=x.msg;
 $('symbol').textContent=x.kind==='hug'?'🫂':x.kind==='kiss'?'💋':'♥';
 if(previous?.role&&state.latest&&previous.latest?.id!==state.latest.id){
  notice(x.love+(x.kind==='letter'?' wrote you a letter':' sent you a '+x.kind+'!'),x.kind);
 }
 if(JSON.stringify(previous?.mail)!==JSON.stringify(state.mail)||
    previous?.profile?.a!==next.profile.a||previous?.profile?.b!==next.profile.b||
    state.mail.some(m=>+m.due>previous?.now&&+m.due<=state.now))renderMail();
}
function renderMail(){
 const mail=$('mail');
 mail.replaceChildren();
 if(!state.mail.length){
  const empty=document.createElement('p');
  empty.className='empty';
  empty.textContent='Your first little moment will appear here.';
  mail.append(empty);
 }
 for(const m of state.mail){
  const row=document.createElement('article'),text=document.createElement('div'),head=document.createElement('div');
  const who=document.createElement('strong'),time=document.createElement('time'),body=document.createElement('p');
  const mine=m.sender===state.role,scheduled=+m.due>state.now,date=new Date(+m.due);
  const sameDay=date.toDateString()===new Date(state.now).toDateString();
  row.className='mailItem '+m.kind;
  head.className='row';
  who.textContent=mine?'You':state.profile[m.sender];
  time.dateTime=date.toISOString();
  time.textContent=(scheduled?'Scheduled · ':'')+(sameDay?'':date.toLocaleDateString([],{day:'numeric',month:'short'})+' · ')+date.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
  body.textContent=m.kind==='letter'?m.body:mine?'Sent a '+m.kind:'Sent you a '+m.kind;
  head.append(who,time);
  text.append(head,body);
  row.append(icon(m.kind),text);
  mail.append(row);
 }
}
click('settings',()=>{
 const p=state.profile,r=state.role,o=r==='a'?'b':'a';
 for(const [id,value] of Object.entries({myLabel:p[r],theirLabel:p[o],myZone:p['z'+r],theirZone:p['z'+o],since:p.start,meet:p.meet,mood:p.mood})){
  if(id.endsWith('Zone')&&!Array.from($(id).options).some(opt=>opt.value===value))$(id).add(new Option(value,value));
  $(id).value=value;
 }
 openDialog('preferences');
});
submit('profile',async()=>{
 const r=state.role,o=r==='a'?'b':'a';
 await api('profile',{[r]:$('myLabel').value.trim(),[o]:$('theirLabel').value.trim(),['z'+r]:$('myZone').value,['z'+o]:$('theirZone').value,start:$('since').value,meet:$('meet').value,mood:$('mood').value});
 $('preferences').close();
 notice('Saved for both of you');
 await refresh();
});
for(const kind of ['hug','kiss']){
 click(kind,async()=>{
  await api('send',{kind});
  notice((kind==='hug'?'Hug':'Kiss')+' sent to '+packet().love+'!',kind);
  await refresh();
 });
}
click('write',()=>openDialog('composer'));
$('body').oninput=()=>$('count').textContent=$('body').value.length+' / 96';
for(const msg of ['Missing you','Goodnight, love','Call me?']){
 const b=document.createElement('button');
 b.type='button';b.textContent=msg;
 b.onclick=()=>{$('body').value=msg;$('body').oninput();$('body').focus()};
 $('chips').append(b);
}
$('schedule').ontoggle=()=>{
 const later=$('schedule').open;
 $('send').textContent=later?'Schedule letter':'Send letter ♡';
 $('due').required=later;
 $('due').disabled=!later;
};
submit('letter',async()=>{
 const later=$('schedule').open,due=later?new Date($('due').value).getTime():0;
 if(later&&!(due>Date.now()))throw Error('Choose a time in the future.');
 const body=$('body').value.trim().replace(/\s+/g,' ');
 if(!body)throw Error('Write a few words first.');
 await api('send',{body,due});
 $('composer').close();
 $('letter').reset();
 $('body').oninput();
 $('schedule').open=false;
 notice(later?'Letter scheduled':'Letter sent','letter');
 await refresh();
});

click('tag',()=>openDialog('device'));
function tagConnected(connected){
 $('sync').hidden=$('wipe').hidden=!connected;
 $('tag').classList.toggle('connected',connected);
 $('pair').textContent=connected?'Disconnect':'Scan & connect';
 if(!connected)$('tagHelp').textContent='Select Ayzen-InfoTag in the Bluetooth list, then scan the QR on its screen.';
 if(!connected)$('ble').textContent='Ready to connect';
}
async function sync(force=false,wipe=false){
 if(!channel)throw Error('Connect the tag first.');
 const json=JSON.stringify(wipe?{pin,wipe:true}:{pin,...packet()});
 if(busy&&force)throw Error("Wait for sync to finish.");if(busy||(!force&&last===json))return;
 busy=true;
 try{
 const bytes=new TextEncoder().encode('\x02'+json+'\n');
 for(let i=0;i<bytes.length;i+=20)await channel.writeValueWithResponse(bytes.slice(i,i+20));
 const ack=new TextDecoder().decode(await channel.readValue());
 if(ack!=='OK')throw Error('Tag: '+ack);
 last=json;$('ble').textContent=wipe?'Cleared':'Synced • '+new Date().toLocaleTimeString();
 }catch(e){device?.gatt.disconnect();throw e}finally{busy=false}
}
let pendingChannel,scanId=0,attempt=0;
const video=$('camera');
function stopCamera(){
 ++scanId;
 video.srcObject?.getTracks().forEach(track=>track.stop());
 video.srcObject=null;
 video.hidden=true;
 $('toggleCamera').textContent='Scan QR';
}
function showManual(message='Enter the PIN shown on your InfoTag.'){
 stopCamera();
 $('ble').textContent=message;
 $('verifyPin').hidden=false;
 $('tagPin').focus();
}
function resetTag(){
 ++attempt;
 stopCamera();
 pendingChannel=channel=device=null;
 last=pin=$('tagPin').value='';
 $('verify').hidden=true;
 $('pair').hidden=$('manual').hidden=$('tagPreview').hidden=false;
 tagConnected(false);
}
function cancelPair(){
 const old=device;
 resetTag();
 if(old?.gatt.connected)old.gatt.disconnect();
}
async function confirmPin(value){
 if(!pendingChannel||!/^\d{6}$/.test(value))return;
 stopCamera();
 pin=value;
 channel=pendingChannel;
 pendingChannel=null;
 cleared=false;
 $('verify').hidden=true;
 $('ble').textContent='Checking your tag…';
 try{
  await sync(true);
  if(!channel)return;
  $('tagPreview').hidden=$('pair').hidden=false;
  $('tagPin').value='';
  tagConnected(true);
  $('tagHelp').textContent='Keep this tab open to sync new messages.';
 }catch(error){cancelPair();throw error}
}
async function scanOLED(){
 stopCamera();
 const id=scanId;
 $('verifyPin').hidden=true;
 $('toggleCamera').textContent='Enter PIN instead';
 $('ble').textContent='Allow camera access to scan the tag.';
 try{
  await import('/jsqr.js');
  if(id!==scanId)return;
  const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'}}});
  if(id!==scanId){stream.getTracks().forEach(track=>track.stop());return}
  video.srcObject=stream;
  video.hidden=false;
  await video.play();
  if(id!==scanId)return;
  $('ble').textContent='Center the QR on your InfoTag in the camera.';
  const canvas=document.createElement('canvas');
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  const deadline=Date.now()+45000;
  while(id===scanId){
   if(Date.now()>deadline||!stream.active)return showManual('Try scanning again or type the PIN.');
   const side=Math.min(video.videoWidth,video.videoHeight);
   if(side&&video.readyState>=2){
    const n=Math.min(side,640);
    if(canvas.width!==n)canvas.width=canvas.height=n;
    ctx.drawImage(video,(video.videoWidth-side)/2,(video.videoHeight-side)/2,side,side,0,0,n,n);
    const result=window.jsQR(ctx.getImageData(0,0,n,n).data,n,n,{inversionAttempts:'dontInvert'});
    const match=/^AYZEN:(\d{6})$/.exec(result?.data||'');
    if(match)return confirmPin(match[1]);
   }
   await new Promise(resolve=>setTimeout(resolve,150));
  }
 }catch{
  if(id===scanId)showManual('Camera unavailable. Type the PIN or allow camera access and retry.');
 }
}
async function selectTag(scan){
 if(channel){cancelPair();return}
 if(!navigator.bluetooth||!isSecureContext)throw Error('Use Chrome on Mac or Android over HTTPS or localhost.');
 const id=++attempt;
 const selected=await navigator.bluetooth.requestDevice({filters:[{services:[service]},{name:'Ayzen-InfoTag'}],optionalServices:[service]});
 if(id!==attempt||!$('device').open)return;
 device=selected;
 selected.addEventListener('gattserverdisconnected',()=>{if(id===attempt)resetTag()},{once:true});
 $('pair').hidden=$('manual').hidden=true;
 $('ble').textContent='Connecting to your tag…';
 try{
  const server=await selected.gatt.connect();
  if(id!==attempt){selected.gatt.disconnect();return}
  const svc=await server.getPrimaryService(service);
  const ch=await svc.getCharacteristic(char);
  if(id!==attempt)return;
  pendingChannel=ch;
  $('verify').hidden=false;
  $('tagPreview').hidden=true;
  if(scan)scanOLED().catch(report);
  else showManual();
 }catch(error){
  if(id===attempt)cancelPair();
  if($('device').open)throw error;
 }
}
click('pair',()=>selectTag(true));
click('manual',()=>selectTag(false));
click('toggleCamera',()=>{if($('verifyPin').hidden)showManual();else scanOLED().catch(report)});
click('stopPair',cancelPair);
submit('verifyPin',()=>confirmPin($('tagPin').value));
$('device').addEventListener('close',()=>{if(!channel)cancelPair()});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&pendingChannel)showManual()});
window.addEventListener('pagehide',stopCamera);
click('sync',async()=>{if(!channel)throw Error('Connect the tag first.');cleared=false;last='';await refresh()});
click('wipe',async()=>{if(confirm('Clear the letter saved on this device?')){await sync(true,true);cleared=true;device.gatt.disconnect()}});

async function initialize(){
 const old=sessionStorage.getItem('ayzen-key');
 let current=await api('state');
 if(old&&current.welcome){
  try{
   await api('restore',{key:old});
   current=await api('state');
  }catch(e){if(![400,401].includes(e.status))throw e}
 }
 if(old)sessionStorage.removeItem('ayzen-key');
 if(current.role)return render(current);
 state=current;
 invite=new URLSearchParams(location.hash.slice(1)).get('join')||'';
 if(invite&&invite!==state.code){
  try{
   const host=await api('invite',{code:invite});
   return welcome('link',host.name);
  }catch(error){report(error)}
 }
 if(invite&&invite===state.code)$('loginError').textContent='This is your invite. Open it on your partner’s phone.';
 clearInvite();
 if(state.pending)showPending();
 else welcome();
}
click('retry',()=>location.reload());
initialize().catch(e=>{
 $('retry').hidden=false;
 $('loading').querySelector('p').textContent='Couldn’t open your mailbox.';
 report(e);
});
window.addEventListener('hashchange',()=>location.reload());
let polling=false;
async function poll(){
 if(!state||state.welcome||polling||submitting||document.hidden)return;
 polling=true;
 try{await refresh()}catch(e){report(e)}
 finally{polling=false}
}
setInterval(poll,3000);
document.addEventListener('visibilitychange',poll);
