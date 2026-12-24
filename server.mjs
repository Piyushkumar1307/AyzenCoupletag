import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {randomBytes,createHash} from 'node:crypto';

const demo=process.argv.includes('--demo'), env=process.env;
let query,transaction;
if(demo){
 const {DatabaseSync}=await import('node:sqlite');
 const db=new DatabaseSync('demo.sqlite');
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
 if(!env.DATABASE_URL||!env.CREATE_KEY||env.CREATE_KEY.length<24) throw Error('Set DATABASE_URL and a long CREATE_KEY. For local demo run npm run demo.');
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
await query(`CREATE TABLE IF NOT EXISTS ayzen_pending(
 token TEXT PRIMARY KEY, batch TEXT NOT NULL, name TEXT, code TEXT UNIQUE, target TEXT, expires BIGINT
)`);
const key=()=>randomBytes(24).toString('hex'),hash=s=>createHash('sha256').update(s).digest('hex');
const newCode=()=>Array.from(randomBytes(8),n=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n%32]).join('');
const normalize=s=>typeof s==='string'?s.trim().replace(/ +/g,' '):'';
const validName=s=>/^[ -~]{1,10}$/.test(s)&&!!s.trim();
const day=86400000;
const gestures={hug:'Sending you a big hug!',kiss:'A kiss just for you!'};
const assets={'/':'index.html','/app.js':'app.js','/style.css':'style.css'};
const limits=new Map();
setInterval(()=>limits.clear(),60000).unref();
function limited(id,max){
 const n=(limits.get(id)||0)+1;
 limits.set(id,n);
 return n>max;
}
async function match(token,name,code){
 return transaction(async run=>{
  // Lock in a consistent order when both partners click Pair at once.
  const rows=await run('SELECT * FROM ayzen_pending WHERE token=$1 OR code=$2 ORDER BY token'+(demo?'':' FOR UPDATE'),[token,code]);
  const me=rows.find(r=>r.token===token),other=rows.find(r=>r.code===code);
  if(!me){
   const [paired]=await run('SELECT id FROM ayzen_pairs WHERE a=$1 OR b=$2',[token,token]);
   return paired?'paired':'unauthorized';
  }
  if(!other||other===me||me.batch!==other.batch||!(me.expires>Date.now())||
     !(other.expires>Date.now())||other.name.toLowerCase()!==name.toLowerCase())return 'invalid';
  if(other.target!==me.code){
   await run('UPDATE ayzen_pending SET target=$1 WHERE token=$2',[code,token]);
   return 'waiting';
  }
  const profile={a:other.name,b:me.name,start:'',meet:'',za:'Asia/Kolkata',zb:'Asia/Kolkata',mood:'Stars'};
  await run('INSERT INTO ayzen_pairs(id,a,b,profile) VALUES ($1,$2,$3,$4)',[key(),other.token,token,JSON.stringify(profile)]);
  await run('DELETE FROM ayzen_pending WHERE token=$1 OR token=$2',[token,other.token]);
  return 'paired';
 });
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
 if(url==='/create'){
  if(demo||d.admin!==env.CREATE_KEY)return fail('Seller key required',403);
  const a=key(),b=key(),batch=key();
  await query('INSERT INTO ayzen_pending(token,batch) VALUES ($1,$2),($3,$4)',[hash(a),batch,hash(b),batch]);
  return send({a,b});
 }
 const auth=req.headers.authorization||'';
 if(url==='/start'){
  const name=normalize(d.name);
  if(!validName(name))return fail('Use 1–10 English characters for your name.');
  if(limited('start:'+ip,20))return fail('Please try again in a minute.',429);
  const personal=auth||(demo?key():'');
  if(!personal)return fail('Enter your personal setup key.');
  const code=newCode(),expires=Date.now()+day;
  if(!auth){
   await query('DELETE FROM ayzen_pending WHERE expires<$1',[Date.now()-7*day]);
   await query('INSERT INTO ayzen_pending(token,batch,name,code,expires) VALUES ($1,$2,$3,$4,$5)',[hash(personal),'demo',name,code,expires]);
  }else{
   const updated=await query('UPDATE ayzen_pending SET name=$1,code=$2,expires=$3,target=NULL WHERE token=$4 AND (code IS NULL OR expires<=$5) RETURNING token',[name,code,expires,hash(personal),Date.now()]);
   if(!updated.length)return fail('Check your key or use Open mailbox to resume.');
  }
  return send({personal});
 }
 const token=hash(auth);
 if(url==='/pair'){
  if(limited('pair:'+ip,30))return fail('Please try again in a minute.',429);
  const code=typeof d.code==='string'?d.code.replace(/[\s-]/g,'').toUpperCase():'';
  const name=normalize(d.name);
  if(!validName(name)||!/^[A-HJ-NP-Z2-9]{8}$/.test(code))return fail('Enter your partner’s name and 8-character code.');
  const result=await match(token,name,code);
  if(result==='unauthorized')return fail('Get your own code first.',401);
  if(result==='invalid')return fail('Check your partner’s name and code. Both codes must still be active.');
  return send({result});
 }
 if(url==='/cancel'){
  await query('UPDATE ayzen_pending SET target=NULL WHERE token=$1',[token]);
  return send({ok:true});
 }
 if(url==='/state'){
  const [me]=await query('SELECT name,code,target,expires FROM ayzen_pending WHERE token=$1',[token]);
  if(me){
   const active=me.expires>Date.now();
   let waiting='';
   if(active&&me.target){
    const [other]=await query('SELECT name FROM ayzen_pending WHERE code=$1 AND expires>$2',[me.target,Date.now()]);
    waiting=other?.name||'';
   }
   return send({pending:true,demo,name:me.name,code:active?me.code:null,waiting});
  }
 }
 const [p]=await query('SELECT * FROM ayzen_pairs WHERE a=$1 OR b=$2',[token,token]);
 if(!p)return fail('Check your personal access key.',401);
 const role=p.a===token?'a':'b',now=Date.now();
 if(url==='/state'){
  const mail=await query('SELECT id,sender,body,due,kind FROM ayzen_mail WHERE pair=$1 AND (due<=$2 OR sender=$3) ORDER BY due DESC LIMIT 100',[p.id,now,role]);
  const [latest]=await query('SELECT id,sender,body,due,kind FROM ayzen_mail WHERE pair=$1 AND due<=$2 AND sender<>$3 ORDER BY due DESC LIMIT 1',[p.id,now,role]);
  return send({role,profile:JSON.parse(p.profile),mail,latest,now,demo});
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
  await query('DELETE FROM ayzen_pairs WHERE id=$1',[p.id]);return send({ok:true});
 }
 fail();
 }catch(e){console.error(e.code||'server error');fail('Storage unavailable. Try again.',503)}
}).listen(Number(env.PORT||3000),demo?'127.0.0.1':'0.0.0.0',()=>console.log('Ayzen running on port '+(env.PORT||3000)));
