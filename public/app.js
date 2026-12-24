const $=id=>document.getElementById(id), fields=['a','b','za','zb','start','meet','mood'];
const service='7b8a0001-6a21-4d5f-9e11-123456789001',char='7b8a0002-6a21-4d5f-9e11-123456789001';
const icons={hug:'🫂',kiss:'💋'};
let token='',state,device,channel,pin='',busy=false,last='',timer,cleared=false,revision=0;
function notice(s,kind){
 const box=$('status');
 box.textContent=s;
 if(icons[kind]){
  const mark=document.createElement('span');
  mark.className=kind;
  mark.textContent=icons[kind];
  box.prepend(mark);
 }
 clearTimeout(timer);
 timer=setTimeout(()=>box.textContent='',kind?4000:7000);
}
function action(id,fn,event='onclick'){
 const el=$(id);
 el[event]=async e=>{
  e.preventDefault();
  const button=event==='onclick'?el:el.querySelector('button');
  if(button.disabled)return;
  button.disabled=true;
  try{await fn()}catch(error){notice(error.message)}
  finally{button.disabled=false}
 };
}
const click=(id,fn)=>action(id,fn);
const submit=(id,fn)=>action(id,fn,'onsubmit');
async function api(path,data={},auth=token){
 const r=await fetch('/'+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:auth},body:JSON.stringify(data)});
 const v=await r.json();
 if(r.status===401&&token&&auth===token)lock();
 if(!r.ok)throw Error(v.error);
 return v;
}
function lock(){
 sessionStorage.removeItem('ayzen-key');
 if(device?.gatt.connected)device.gatt.disconnect();
 location.reload();
}
click('logout',lock);
function remember(key){
 token=key;
 sessionStorage.setItem('ayzen-key',key);
 $('personal').value=key;
 $('backup').hidden=$('logout').hidden=false;
}
function showMode(demo){
 $('mode').textContent=demo?'Local demo':'';
 $('seller').hidden=$('setupField').hidden=demo;
 $('setup').required=!demo;
 $('start').disabled=false;
}
async function start(name,access){
 const {personal}=await api('start',{name},access);
 remember(personal);
 $('setup').value='';
 await refresh();
}
submit('begin',()=>start($('myName').value,$('setup').value.trim()));
submit('create',async()=>{
 const k=await api('create',{admin:$('admin').value});
 $('admin').value='';
 $('ka').value=k.a;$('kb').value=k.b;$('keys').hidden=false;
});
submit('access',async()=>{
 const key=$('key').value.trim();
 if(!key)throw Error('Enter your private access key.');
 const next=await api('state',{},key);
 if(next.pending&&!next.name){
  $('setup').value=key;
  $('existing').open=false;
  $('myName').focus();
  notice('Enter your name to get your code.');
 }else{
  remember(key);
  render(next);
 }
 $('key').value='';
});
submit('match',async()=>{
 await api('pair',{name:$('partner').value,code:$('partnerCode').value});
 await refresh();
});
click('cancel',async()=>{
 await api('cancel');
 $('partner').value=$('partnerCode').value='';
 await refresh();
});
click('renew',()=>start(state.name,token));
click('copy',async()=>{
 await navigator.clipboard.writeText($('code').textContent);
 notice('Code copied. Share your name too.');
});
click('copyKey',async()=>{
 await navigator.clipboard.writeText(token);
 notice('Private key copied. Save it somewhere safe.');
});
click('reveal',()=>{
 const reveal=$('personal').type==='password';
 $('personal').type=reveal?'text':'password';
 $('reveal').textContent=reveal?'Hide key':'Show key';
});
function showPending(p){
 $('welcome').hidden=true;
 $('connect').hidden=false;
 $('greeting').textContent='Hi, '+p.name+'!';
 $('code').textContent=p.code?p.code.slice(0,4)+'-'+p.code.slice(4):'Expired';
 $('copy').hidden=!p.code;
 $('match').hidden=!p.code||!!p.waiting;
 $('waiting').hidden=!p.waiting;
 $('waitName').textContent='Waiting for '+p.waiting+'…';
 $('renewal').hidden=!!p.code;
}
for(const id of ['za','zb'])for(const z of new Set(['Asia/Kolkata','UTC',...Intl.supportedValuesOf('timeZone')]))$(id).add(new Option(z,z));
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
 render(next);
 if(channel&&!cleared&&!state.pending)await sync();
}
function render(next){
 const previous=state;
 state=next;
 if(state.pending)return showPending(state);
 $('login').hidden=true;
 $('desk').hidden=false;
 const p=state.profile,x=packet();
 if(!previous||previous.pending){
  for(const k of fields)$(k).value=p[k];
  $('partnerCode').value='';
  if(previous?.pending)notice('Paired! Your mailbox is ready.');
 }
 $('who').textContent='OUR MAILBOX';
 $('names').textContent=x.me+' & '+x.love;
 $('to').textContent='Dear '+x.love+',';
 $('dates').textContent=[x.days>=0?x.days+' days together':'',x.left>=0?x.left+' days to meet':''].filter(Boolean).join(' • ');
 $('preview').textContent=x.msg;
 $('symbol').textContent=icons[x.kind]||'♥';
 $('clocks').textContent=x.t+'  /  '+x.u;
 if(icons[x.kind]&&previous&&previous.latest?.id!==state.latest.id){
  notice(x.love+' sent you a '+x.kind+'!',x.kind);
 }
 const mail=$('mail');
 const changed=JSON.stringify(state.mail)!==JSON.stringify(previous?.mail)||
  previous?.profile?.a!==p.a||previous?.profile?.b!==p.b||
  state.mail.some(m=>+m.due>previous?.now&&+m.due<=state.now);
 if(!changed)return;
 mail.replaceChildren();
 if(!state.mail.length)mail.textContent='Send a hug, a kiss or your first letter.';
 for(const m of state.mail){
  const row=document.createElement('div'),title=document.createElement('small'),body=document.createElement('p');
  title.textContent=(+m.due>state.now?'Scheduled • ':'')+p[m.sender]+' • '+new Date(+m.due).toLocaleString();
  body.textContent=(icons[m.kind]?icons[m.kind]+'  ':'')+m.body;
  row.append(title,body);
  mail.append(row);
 }
}
click('save',async()=>{
 await api('profile',Object.fromEntries(fields.map(k=>[k,$(k).value])));
 notice('Saved for both');
 await refresh();
});
for(const msg of ['Missing you','Goodnight, love','Call me?']){
 const b=document.createElement('button');b.textContent=msg;b.onclick=()=>$('body').value=msg;$('chips').append(b);
}
for(const kind of ['hug','kiss']){
 click(kind,async()=>{
  await api('send',{kind});
  notice((kind==='hug'?'Hug':'Kiss')+' sent to '+packet().love+'!',kind);
  await refresh();
 });
}
click('send',async()=>{
 const due=$('due').valueAsNumber?new Date($('due').value).getTime():0;
 await api('send',{body:$('body').value.trim().replace(/\s+/g,' '),due});
 $('body').value=$('due').value='';
 notice(due>Date.now()?'Letter scheduled':'Letter posted');
 await refresh();
});
click('erase',async()=>{if(prompt('Permanently erase both partners’ mailbox? Type DELETE')==='DELETE'){await api('erase',{confirm:'DELETE'});lock()}});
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
click('pair',async()=>{
 if(channel){device.gatt.disconnect();return}
 if(!navigator.bluetooth||!isSecureContext)throw Error('Use Chrome on Mac or Android over HTTPS or localhost.');
 device=await navigator.bluetooth.requestDevice({filters:[{services:[service]},{name:'Ayzen-InfoTag'}],optionalServices:[service]});
 device.addEventListener('gattserverdisconnected',()=>{channel=null;$('sync').hidden=true;last=pin='';$('pair').textContent='Connect InfoTag';$('ble').textContent='Offline'},{once:true});
 try{
 const server=await device.gatt.connect(),svc=await server.getPrimaryService(service);
 const ch=await svc.getCharacteristic(char);
 pin=prompt('Enter the six digits on your OLED')||'';
 if(!/^\d{6}$/.test(pin))throw Error('Pairing cancelled');
 channel=ch;$('sync').hidden=false;cleared=false;$('pair').textContent='Disconnect';await sync(true);
 }catch(e){device.gatt.disconnect();throw e}
});
click('sync',async()=>{if(!channel)throw Error('Connect the tag first.');cleared=false;last='';await refresh()});
click('wipe',async()=>{if(confirm('Clear the letter saved on this device?')){await sync(true,true);cleared=true;device.gatt.disconnect()}});

async function initialize(){
 const saved=sessionStorage.getItem('ayzen-key');
 if(saved){
  remember(saved);
  await refresh();
  showMode(state.demo);
 }else{
  showMode((await api('mode')).demo);
 }
}
initialize().catch(e=>notice(e.message));
let polling=false;
async function poll(){
 if(!token||polling||document.hidden)return;
 polling=true;
 try{await refresh()}catch(e){notice(e.message)}
 finally{polling=false}
}
setInterval(poll,3000);
document.addEventListener('visibilitychange',poll);
