// Run against a disposable local demo only.
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const src=readFileSync('public/app.js','utf8');
const base='http://127.0.0.1:'+(process.env.PORT||3000);
async function request(path,data={},token='',expected=200){
 const r=await fetch(base+'/'+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:token},body:JSON.stringify(data)});
 const value=await r.json();
 assert.equal(r.status,expected,value.error||path);
 return value;
}
assert.equal((await request('mode')).demo,true);
function client(key){
 const elements={};
 function element(){return {value:'',add(){},append(){},prepend(){},replaceChildren(){}}}
 const ctx=vm.createContext({
  document:{getElementById:id=>elements[id]??=element(),createElement:element,addEventListener(){}},
  sessionStorage:{getItem(){}},Option:class{},setInterval(){},setTimeout(){},clearTimeout(){},
  fetch:(path,o)=>fetch(base+path,o),TextEncoder,TextDecoder
 });
 vm.runInContext(src,ctx);
 const run=code=>vm.runInContext(code,ctx);
 run('token='+JSON.stringify(key));
 return run;
}
async function checkFrame(run,kind){
 await run(`buf=[];pin='123456';channel={writeValueWithResponse:async a=>{if(a.length>20)throw Error('chunk');buf.push(...a)},readValue:async()=>new TextEncoder().encode('OK')};sync(true)`);
 const frame=run('new TextDecoder().decode(new Uint8Array(buf))');
 assert.equal(frame[0],'\x02');
 assert.equal(frame.at(-1),'\n');
 assert.ok(frame.length<=512);
 const data=JSON.parse(frame.slice(1));
 assert.equal(data.kind,kind);
 assert.equal(data.msg,run('state.latest.body'));
 run('channel=null');
}
async function begin(name){
 const {personal}=await request('start',{name});
 const {code}=await request('state',{},personal);
 return {personal,name,code};
}
const raj=await begin('Raj'),mira=await begin('Mira');
const a=client(raj.personal),b=client(mira.personal);
const pair=(me,other,status)=>request('pair',{name:other.name,code:other.code},me.personal,status);
try{
 assert.notEqual(raj.code,mira.code);
 await request('state',{},raj.code,401);
 await request('send',{kind:'hug'},raj.personal,401);
 await pair(raj,raj,400);
 await pair(raj,{...mira,name:'Wrong'},400);
 await pair(raj,{...mira,code:'00000000'},400);
 assert.equal((await pair(raj,mira)).result,'waiting');
 assert.equal((await request('state',{},raj.personal)).waiting,'Mira');
 assert.equal((await request('state',{},mira.personal)).waiting,'');
 await request('cancel',{},raj.personal);
 assert.equal((await pair(mira,raj)).result,'waiting');
 assert.equal((await pair(raj,{name:'mira',code:mira.code.slice(0,4)+'-'+mira.code.slice(4)})).result,'paired');
 await a('refresh()');await b('refresh()');
 assert.equal(a('packet().me'),'Raj');
 assert.equal(b('packet().love'),'Raj');
 await a("api('profile',{...state.profile,zb:'Europe/London'})");
 await a("api('send',{body:'Moonlight'})");
 await a("api('send',{body:'Later',due:Date.now()+86400000})");
 await b("refresh()");
 assert.equal(b("state.mail.length"),1);
 assert.equal(b("packet().msg"),'Moonlight');
 assert.equal(b("state.profile.zb"),'Europe/London');
 await checkFrame(b,'letter');
 await b("api('send',{body:'Stars'})");await a("refresh()");
 assert.equal(a("packet().msg"),'Stars');
 await request('send',{kind:'invalid'},raj.personal,400);
 await request('send',{kind:'hug',due:Date.now()+86400000,body:'ignored'},raj.personal);
 await b('refresh()');
 assert.equal(b('packet().msg'),'Sending you a big hug!');
 await checkFrame(b,'hug');
 await b("api('send',{kind:'kiss'})");await a('refresh()');
 assert.equal(a('packet().msg'),'A kiss just for you!');
 await checkFrame(a,'kiss');
}finally{
 await request('erase',{confirm:'DELETE'},raj.personal);
}
await request('state',{},mira.personal,401);
const x=await begin('Sam'),y=await begin('Sam');
const results=await Promise.all([pair(x,y),pair(y,x)]);
assert.deepEqual(results.map(v=>v.result).sort(),['paired','waiting']);
await request('erase',{confirm:'DELETE'},x.personal);
console.log('PASS: mutual pairing, simultaneous pairing, access, profile, letters, scheduling, hug, kiss, simulated BLE frames, deletion');
