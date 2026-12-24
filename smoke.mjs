// Run against a disposable local demo only.
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const src=readFileSync('public/app.js','utf8');
const base='http://127.0.0.1:'+(process.env.PORT||3000);

function client(){
 let cookie='';
 return async(path,data={},expected=200)=>{
  const r=await fetch(base+'/'+path,{method:'POST',headers:{'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(data)});
  const header=r.headers.get('set-cookie');
  if(header){
   assert.match(header,/HttpOnly/);
   cookie=header.split(';')[0];
  }
  const value=await r.json();
  assert.equal(r.status,expected,value.error||path);
  return value;
 };
}

async function checkFrame(state,kind){
 const elements={};
 const el=()=>({value:'',addEventListener(){},add(){},append(){},prepend(){},replaceChildren(){}});
 const ctx=vm.createContext({
  document:{getElementById:id=>elements[id]??=el(),createElement:el,addEventListener(){},querySelectorAll(){return []}},
  window:{addEventListener(){}},sessionStorage:{getItem(){}},Option:class{},setInterval(){},setTimeout(){},clearTimeout(){},
  fetch:()=>new Promise(()=>{}),TextEncoder,TextDecoder,mailbox:state
 });
 vm.runInContext(src,ctx);
 await vm.runInContext(`state=mailbox;const buf=[];pin='123456';
  channel={writeValueWithResponse:async a=>{if(a.length>20)throw Error('chunk');buf.push(...a)},readValue:async()=>new TextEncoder().encode('OK')};
  sync(true)`,ctx);
 const frame=vm.runInContext('new TextDecoder().decode(new Uint8Array(buf))',ctx);
 assert.equal(frame[0],'\x02');
 assert.equal(frame.at(-1),'\n');
 assert.ok(frame.length<=512);
 const data=JSON.parse(frame.slice(1));
 assert.equal(data.kind,kind);
 assert.equal(data.msg,state.latest.body);
 assert.equal(data.love,state.profile[state.role==='a'?'b':'a']);
}

const a=client(),b=client(),c=client();
assert.equal((await a('mode')).demo,true);
assert.equal((await a('state')).welcome,true);
await a('start',{name:'   '},400);
const {code}=await a('start',{name:'Raj',zone:'Asia/Kolkata'});
assert.equal(code.length,10);
assert.equal((await b('invite',{code})).name,'Raj');
await a('join',{name:'Raj',code},400);
await b('invite',{code:'00000-00000'},400);
await b('restore',{key:code},400);
await b('send',{kind:'hug'},401);
const first=await b('start',{name:'Mira'});
await b('cancel');
await c('invite',{code:first.code},400);
await b('start',{name:'Mira'});
const formatted=code.slice(0,5).toLowerCase()+'-'+code.slice(5);
await b('join',{name:'Mira',zone:'Europe/London',code:formatted});
try{
 await c('invite',{code},400);
 const {profile}=await a('state');
 assert.equal(profile.a,'Raj');
 assert.equal(profile.b,'Mira');
 assert.equal(profile.zb,'Europe/London');
 const {key}=await a('backup');
 await a('logout');
 assert.equal((await a('state')).welcome,true);
 await a('restore',{key});
 assert.equal((await a('state')).role,'a');
 await a('profile',{...profile,mood:'Hearts'});
 await a('send',{body:'Moonlight'});
 await a('send',{body:'Later',due:Date.now()+86400000});
 const state=await b('state');
 assert.equal(state.profile.mood,'Hearts');
 assert.equal(state.mail.length,1);
 assert.equal(state.latest.body,'Moonlight');
 await checkFrame(state,'letter');
 await b('send',{body:'Stars'});
 assert.equal((await a('state')).latest.body,'Stars');
 await a('send',{kind:'incorrect'},400);
 await a('send',{kind:'hug',due:Date.now()+86400000,body:'ignored'});
 await checkFrame(await b('state'),'hug');
 await b('send',{kind:'kiss'});
 await checkFrame(await a('state'),'kiss');
}finally{
 await a('erase',{confirm:'DELETE'});
}
assert.equal((await b('state')).welcome,true);
const host=await a('start',{name:'Sam'});
await b('start',{name:'Sam'});
await c('start',{name:'Sam'});
const result=await Promise.allSettled([b('join',{name:'Sam',code:host.code}),c('join',{name:'Sam',code:host.code})]);
assert.equal(result.filter(r=>r.status==='fulfilled').length,1);
assert.equal(result.find(r=>r.status==='rejected').reason.actual,400);
await (result[0].status==='fulfilled'?c:b)('cancel');
await a('erase',{confirm:'DELETE'});
console.log('PASS: single-use invites, cancellation, race, sign-out, restore, profile, letters, scheduling, hug, kiss, simulated BLE, deletion');
