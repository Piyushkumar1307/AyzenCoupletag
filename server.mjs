import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {randomBytes,createHash} from 'node:crypto';

const demo=process.argv.includes('--demo'), env=process.env;
// A separate local-only preview lets you try the mailbox without pairing.
const sample=demo&&process.argv.includes('--sample');
let query,transaction;
if(demo){
 const {DatabaseSync}=await import('node:sqlite');
 const db=new DatabaseSync(sample?':memory:':'demo.sqlite');
 const run=(sql,args=[])=>db.prepare(sql.replace(/\$\d+/g,'?')).all(...args);
 // Keep unrelated requests out of an open transaction on the shared connection.
 let tail=Promise.resolve();
 function serial(fn){
  const result=tail.then(fn);
  tail=result.catch(()=>{});
  return result;
 }
 query=(sql,args)=>serial(()=>run(sql,args));
 transaction=fn=>serial(async()=>{
  run('BEGIN IMMEDIATE');
  try{const result=await fn(run);run('COMMIT');return result}
  catch(e){run('ROLLBACK');throw e}
 });
}else{
 if(!env.DATABASE_URL)throw Error('Set DATABASE_URL for Postgres or run npm run demo locally.');
 const {Pool}=await import('pg');
 const pool=new Pool({connectionString:env.DATABASE_URL,max:5});
 query=async(sql,args)=>(await pool.query(sql,args)).rows;
 transaction=async fn=>{
  const c=await pool.connect();
  try{
   await c.query('BEGIN');
   const result=await fn(async(sql,args)=>(await c.query(sql,args)).rows);
   await c.query('COMMIT');
   return result;
  }catch(e){await c.query('ROLLBACK');throw e}
  finally{c.release()}
 };
}
await query('CREATE TABLE IF NOT EXISTS ayzen_pairs(id TEXT PRIMARY KEY, a TEXT UNIQUE, b TEXT UNIQUE, profile TEXT NOT NULL)');
await query('CREATE TABLE IF NOT EXISTS ayzen_mail(id TEXT PRIMARY KEY, pair TEXT REFERENCES ayzen_pairs(id) ON DELETE CASCADE, sender TEXT, body TEXT, due BIGINT)');
await query('CREATE INDEX IF NOT EXISTS ayzen_due ON ayzen_mail(pair,due)');
if(!demo || !(await query('PRAGMA table_info(ayzen_mail)')).some(c=>c.name==='kind')){
 await query(`ALTER TABLE ayzen_mail ADD COLUMN ${demo?'':'IF NOT EXISTS '}kind TEXT NOT NULL DEFAULT 'letter'`);
}
await query(`CREATE TABLE IF NOT EXISTS ayzen_invites(
 token TEXT PRIMARY KEY, name TEXT NOT NULL, code TEXT UNIQUE NOT NULL, zone TEXT NOT NULL, expires BIGINT NOT NULL
)`);
const key=()=>randomBytes(24).toString('hex'),hash=s=>createHash('sha256').update(s).digest('hex');
const newCode=()=>Array.from(randomBytes(10),n=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n%32]).join('');
const normalize=s=>typeof s==='string'?s.trim().replace(/ +/g,' '):'';
const validName=s=>/^[ -~]{1,10}$/.test(s)&&!!s.trim();
const day=86400000;
const gestures={hug:'Sending you a big hug!',kiss:'A kiss just for you!'};
const assets={'/':'index.html','/app.js':'app.js','/jsqr.js':'jsqr.js','/style.css':'style.css'};
const limits=new Map();
setInterval(()=>limits.clear(),60000).unref();
function limited(id,max){
 const n=(limits.get(id)||0)+1;
 limits.set(id,n);
 return n>max;
}
// Only invites created for this flow can be accepted with a single code.
// Older reciprocal codes were never intended to grant access on their own.

const cleanCode=s=>typeof s==='string'?s.replace(/[\s-]/g,'').toUpperCase():'';
const validCode=s=>/^[A-HJ-NP-Z2-9]{10}$/.test(s);
const invalidInvite='That invite has expired or was used. Ask for a fresh link.';
const cookieName=demo?'ayzen_demo_'+(env.PORT||3000):'__Host-ayzen';
let sampleSession;
async function seedSample(){
 const pair=key(),personal=key();
 const profile={a:'Mira',b:'Piyush',za:'Asia/Kolkata',zb:'Asia/Kolkata',start:'',meet:'',mood:'Stars'};
 await query('INSERT INTO ayzen_pairs(id,a,b,profile) VALUES ($1,$2,$3,$4)',[pair,hash(personal),hash(key()),JSON.stringify(profile)]);
 const items=[
  ['b','letter','Meet me on the terrace tonight?',2],
  ['a','letter','I saved the last piece of cake for you.',9],
  ['b','kiss',gestures.kiss,20],
  ['a','hug',gestures.hug,35]
 ];
 for(const [sender,kind,body,minutes] of items){
  await query('INSERT INTO ayzen_mail(id,pair,sender,body,due,kind) VALUES ($1,$2,$3,$4,$5,$6)',[key(),pair,sender,body,Date.now()-minutes*60000,kind]);
 }
 sampleSession=personal;
}
if(sample)await seedSample();
async function join(token,name,code,zone){
 return transaction(async run=>{
  // Lock both invitations in a stable order. Each link can create just one pair.
  const rows=await run('SELECT * FROM ayzen_invites WHERE token=$1 OR code=$2 ORDER BY token'+(demo?'':' FOR UPDATE'),[token,code]);
  const host=rows.find(r=>r.code===code);
  if(!host||host.expires<=Date.now())return invalidInvite;
  if(host.token===token)return 'This is your own invite. Send it to your partner.';
  const guest=rows.find(r=>r.token===token);
  if(!guest)return 'Refresh to see your mailbox.';
  const profile={a:host.name,b:name,start:'',meet:'',za:host.zone||'Asia/Kolkata',zb:zone,mood:'Stars'};
  await run('INSERT INTO ayzen_pairs(id,a,b,profile) VALUES ($1,$2,$3,$4)',[key(),host.token,token,JSON.stringify(profile)]);
  await run('DELETE FROM ayzen_invites WHERE token=$1 OR token=$2',[token,host.token]);
 });
}
function localZone(zone){
 if(typeof zone==='string'&&zone.length<80){
  try{return new Intl.DateTimeFormat('en',{timeZone:zone}).resolvedOptions().timeZone}catch{}
 }
 return 'Asia/Kolkata';
}
http.createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'");
 res.setHeader('Content-Type','application/json');
 const send=(v,status=200)=>{res.statusCode=status;res.end(JSON.stringify(v))};
 const fail=(msg='Invalid request',status=400)=>send({error:msg},status);
 try{
 const url=req.url.split('?')[0];
 if(url==='/favicon.ico'){res.writeHead(204);return res.end()}
 const cookie=(req.headers.cookie||'').split(/;\s*/).find(c=>c.startsWith(cookieName+'='));
 const auth=cookie?.slice(cookieName.length+1)||'';
 function session(value){
  res.setHeader('Set-Cookie',cookieName+'='+value+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+(value?31536000:0)+(demo?'':'; Secure'));
 }
 if(sample&&url==='/sample'){
  session(sampleSession);
  res.writeHead(303,{Location:'/'});
  return res.end();
 }
 if(Object.hasOwn(assets,url)){
  res.setHeader('Content-Type',url==='/'?'text/html; charset=utf-8':url.endsWith('js')?'application/javascript':'text/css');
  return res.end(await readFile(new URL('./public/'+assets[url],import.meta.url)));
 }
 if(req.method!=='POST'||req.headers['content-type']!=='application/json')return fail();
 const ip=req.socket.remoteAddress;
 if(limited(ip,600))return fail('Slow down',429);
 let raw='';req.setEncoding('utf8');
 for await(const part of req){raw+=part;if(raw.length>4096)return fail()}
 let d;try{d=JSON.parse(raw)}catch{return fail()}
 if(!d||typeof d!=='object')return fail();
 if(url==='/mode')return send({demo});
 if(url==='/logout'){session('');return send({ok:true})}
 if(url==='/restore'){
  if(limited('restore:'+ip,15))return fail('Please try again in a minute.',429);
  const personal=normalize(d.key);
  if(!/^[0-9a-f]{48}$/.test(personal))return fail('Use the backup from your mailbox settings.');
  const t=hash(personal);
  const [found]=await query('SELECT id FROM ayzen_pairs WHERE a=$1 OR b=$2',[t,t]);
  if(!found)return fail('This backup does not match an existing mailbox.',401);
  session(personal);
  return send({ok:true});
 }
 if(url==='/invite'||url==='/join'){
  if(limited('invite:'+ip,30))return fail('Please try again in a minute.',429);
  const code=cleanCode(d.code);
  if(!validCode(code))return fail('Check the 10 characters of your invite code.');
  if(url==='/invite'){
   const [row]=await query('SELECT name FROM ayzen_invites WHERE code=$1 AND expires>$2',[code,Date.now()]);
   return row?send({name:row.name}):fail(invalidInvite);
  }
  if(!auth)return fail('Enter your name first.',401);
  const name=normalize(d.name);
  if(!validName(name))return fail('Use 1–10 English characters for your name.');
  const error=await join(hash(auth),name,code,localZone(d.zone));
  return error?fail(error):send({ok:true});
 }
 if(url==='/start'){
  const name=normalize(d.name);
  if(!validName(name))return fail('Use 1–10 English characters for your name.');
  if(limited('start:'+ip,20))return fail('Please try again in a minute.',429);
  const personal=auth||key();
  const code=newCode(),expires=Date.now()+day,zone=localZone(d.zone);
  if(auth){
   const updated=await query('UPDATE ayzen_invites SET name=$1,code=$2,expires=$3,zone=$4 WHERE token=$5 RETURNING token',[name,code,expires,zone,hash(personal)]);
   if(!updated.length)return fail('Refresh to see your mailbox.',409);
  }else{
   await query('DELETE FROM ayzen_invites WHERE expires<$1',[Date.now()-7*day]);
   await query('INSERT INTO ayzen_invites(token,name,code,expires,zone) VALUES ($1,$2,$3,$4,$5)',[hash(personal),name,code,expires,zone]);
  }
  session(personal);
  return send({pending:true,name,code,expires});
 }
 if(!auth&&url==='/state')return send({welcome:true});
 if(!auth)return fail('Open your mailbox first.',401);
 const token=hash(auth);
 if(url==='/cancel'){
  const removed=await query('DELETE FROM ayzen_invites WHERE token=$1 RETURNING token',[token]);
  if(!removed.length)return fail('Refresh to see your mailbox.',409);
  session('');
  return send({ok:true});
 }
 if(url==='/state'){
  const [me]=await query('SELECT name,code,expires FROM ayzen_invites WHERE token=$1',[token]);
  if(me)return send({pending:true,name:me.name,code:me.expires>Date.now()?me.code:null,expires:me.expires});
 }
 const [p]=await query('SELECT * FROM ayzen_pairs WHERE a=$1 OR b=$2',[token,token]);
 if(!p){
  if(url==='/state'){session('');return send({welcome:true})}
  return fail('Your mailbox is no longer available on this browser.',401);
 }
 const account=hash('session:'+token).slice(0,16);
 if(req.headers['x-ayzen-account']&&req.headers['x-ayzen-account']!==account)return fail('Your active mailbox changed. Refresh to continue.',409);
 if(url==='/backup')return send({key:auth});
 const role=p.a===token?'a':'b',now=Date.now();
 if(url==='/state'){
  const mail=await query('SELECT id,sender,body,due,kind FROM ayzen_mail WHERE pair=$1 AND (due<=$2 OR sender=$3) ORDER BY due DESC LIMIT 100',[p.id,now,role]);
  const [latest]=await query('SELECT id,sender,body,due,kind FROM ayzen_mail WHERE pair=$1 AND due<=$2 AND sender<>$3 ORDER BY due DESC LIMIT 1',[p.id,now,role]);
  return send({role,profile:JSON.parse(p.profile),mail,latest,now,demo,account});
 }
 if(url==='/send'){
  const kind=d.kind===undefined?'letter':d.kind;
  if(typeof kind!=='string'||(kind!=='letter'&&!Object.hasOwn(gestures,kind)))return fail('Unknown gesture.');
  const body=kind==='letter'?d.body:gestures[kind];
  const due=kind==='letter'?(Number(d.due)||now):now;
  if(typeof body!=='string'||!/^([ -~]){1,96}$/.test(body)||!body.trim()||!Number.isSafeInteger(due)||due>now+366*day)return fail('Use 1–96 printable English characters, within a year.');
  await query('INSERT INTO ayzen_mail(id,pair,sender,body,due,kind) VALUES ($1,$2,$3,$4,$5,$6)',[key(),p.id,role,body,Math.max(now,due),kind]);
  return send({ok:true});
 }
 if(url==='/profile'){
  const {a,b,start,meet,za,zb,mood}=d;
  if(![a,b].every(x=>typeof x==='string'&&validName(x))||!['Stars','Hearts','Quiet'].includes(mood))return fail('Check names and theme.');
  for(const date of [start,meet])if(date!==''&&(!/^\d{4}-\d\d-\d\d$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date))return fail('Check dates.');
  try{for(const zone of [za,zb]){if(typeof zone!=='string')return fail();new Intl.DateTimeFormat('en',{timeZone:zone})}}catch{return fail('Check time zones.')}
  await query('UPDATE ayzen_pairs SET profile=$1 WHERE id=$2',[JSON.stringify({a,b,start,meet,za,zb,mood}),p.id]);
  return send({ok:true});
 }
 if(url==='/erase'&&d.confirm==='DELETE'){
  await query('DELETE FROM ayzen_pairs WHERE id=$1',[p.id]);
  if(sample&&auth===sampleSession)await seedSample();
  session('');
  return send({ok:true});
 }
 fail();
 }catch(e){console.error(e.code||'server error');fail('Storage unavailable. Try again.',503)}
}).listen(Number(env.PORT||3000),demo?'127.0.0.1':'0.0.0.0',()=>console.log('Ayzen running on port '+(env.PORT||3000)));
