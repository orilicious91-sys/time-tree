// Where your work is kept: on this device first, then in your own private GitHub repository.
// Every name below belongs to this app only, so it can never touch Time tree or Picture atlas.
const BPA=(()=>{
const APP='evaluate',FILE='evaluate.json',KEY=APP+':sync',API='https://api.github.com';
const docs=new Map,subs=new Map;let cfg=null,etag=null,sha=null,dirty=false,busy=false,timer=0,state='',tell=()=>{};
const status=s=>{state=s;tell(s)};
/* --- this device (IndexedDB) --- */
let dbp;const open=()=>dbp||(dbp=new Promise((r,j)=>{const o=indexedDB.open(APP,1);o.onupgradeneeded=()=>{o.result.createObjectStore('docs');o.result.createObjectStore('files')};o.onsuccess=()=>r(o.result);o.onerror=()=>j(o.error)}));
const done=t=>new Promise((r,j)=>{t.oncomplete=()=>r();t.onerror=t.onabort=()=>j(t.error)});
async function load(){const s=(await open()).transaction('docs').objectStore('docs'),q=f=>new Promise((r,j)=>{const x=s[f]();x.onsuccess=()=>r(x.result);x.onerror=()=>j(x.error)});
  const[k,v]=await Promise.all([q('getAllKeys'),q('getAll')]);const ch=new Set;k.forEach((p,i)=>{const o=docs.get(p);if(!o||v[i].t>o.t){docs.set(p,v[i]);ch.add(p.split('/')[0])}});ch.forEach(fire);return k.length}
async function keep(L){const t=(await open()).transaction('docs','readwrite'),s=t.objectStore('docs');for(const[p,v]of L)s.put(v,p);await done(t)}
const files={async get(k){try{const s=(await open()).transaction('files').objectStore('files');return await new Promise(r=>{const q=s.get(k);q.onsuccess=()=>r(q.result);q.onerror=()=>r(null)})}catch{return null}},
  async set(k,v){try{const t=(await open()).transaction('files','readwrite');t.objectStore('files').put(v,k);await done(t)}catch{}}};
/* Topics from the first version become subcategories. Every device works it out the same way, so nothing is doubled. */
const slug=s=>s.normalize('NFD').replace(/[^A-Za-z0-9]+/g,'-').toLowerCase().replace(/^-|-$/g,'').slice(0,40)||'topic';
function tidy(){const L=[],set=(p,v)=>{docs.set(p,v);L.push([p,v])};
  for(const[p,v]of[...docs]){if(v.x||!p.startsWith('questions/')||!v.d||!('t'in v.d))continue;const{t:name,...d}=v.d,t=v.t<=1?1:v.t+1;let c=d.ch;
    if(name&&docs.has('chapters/'+c)){const id=c+'-'+slug(name),o=docs.get('chapters/'+id);if(!o)set('chapters/'+id,{d:{name,n:d.n||0,parent:c},t});if(!o||!o.x)c=id}
    set(p,{d:{...d,ch:c},t})}
  return L}
/* --- what the screens use --- */
const list=c=>[...docs].filter(([p,v])=>p.startsWith(c+'/')&&!v.x).map(([p,v])=>({id:p.slice(c.length+1),data:()=>v.d}));
const fire=c=>(subs.get(c)||[]).forEach(f=>f({docs:list(c),metadata:{fromCache:false}}));
async function write(p,v){const o=docs.get(p);const n={...v,t:Math.max(Date.now(),(o?.t||0)+1)};docs.set(p,n);await keep([[p,n]]);fire(p.split('/')[0]);dirty=true;mark(true);soon()}
const mark=b=>{try{b?localStorage.setItem(APP+':unsent','1'):localStorage.removeItem(APP+':unsent')}catch{}};
const settle=async()=>{const L=tidy();if(!L.length)return false;await keep(L);fire('chapters');fire('questions');const sent=L.some(([,v])=>v.t>1);if(sent){dirty=true;mark(true)}return sent};
const ready=(async()=>{if(!await load()){const s=await(await fetch('starter.json')).json(),L=[];for(const c in s)for(const id in s[c])L.push([c+'/'+id,{d:s[c][id],t:1}]);L.forEach(([p,v])=>docs.set(p,v));await keep(L)}
  try{cfg=JSON.parse(localStorage.getItem(KEY));dirty=!!localStorage.getItem(APP+':unsent')}catch{}
  // the starter glossary, once per device; words you changed or deleted elsewhere win over it
  try{if(!localStorage.getItem(APP+':terms1')){const s=await(await fetch('starter.json',{cache:'no-cache'})).json(),L=Object.entries(s.terms||{}).filter(([id])=>!docs.has('terms/'+id)).map(([id,d])=>['terms/'+id,{d,t:1}]);L.forEach(([p,v])=>docs.set(p,v));await keep(L);if(s.terms)localStorage.setItem(APP+':terms1','1')}}catch{}
  await settle();
  status(cfg?'Checking for news':'Only on this device');if(cfg)sync()})();
const db={collection:c=>({onSnapshot(f,bad){ready.then(()=>{subs.set(c,[...(subs.get(c)||[]),f]);f({docs:list(c),metadata:{fromCache:false}})},()=>bad?.({code:'unavailable'}))}}),
  doc:p=>({set:d=>write(p,{d:JSON.parse(JSON.stringify(d))}),delete:()=>write(p,{x:1})})};
/* --- the private repository --- */
const enc=s=>{let o='';for(const b of new TextEncoder().encode(s))o+=String.fromCharCode(b);return btoa(o)},dec=s=>new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g,'')),c=>c.charCodeAt(0)));
const call=(path,o={},c=cfg)=>fetch(API+'/repos/'+c.repo+path,{cache:'no-store',...o,headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+c.token,...o.headers}});
const bundle=()=>{const o={};for(const p of[...docs.keys()].sort()){const v=docs.get(p);if(v.t<=1)continue;if(v.d?.vec){const{vec,vs,...d}=v.d;o[p]={d,t:v.t}}else o[p]=v}return{app:APP,version:1,docs:o}};
async function merge(b){if(b?.app!==APP||typeof b.docs!=='object')throw Error('other');const L=[],ch=new Set;let ours=false;
  for(const[p,v]of Object.entries(b.docs)){const o=docs.get(p);if(!o||v.t>o.t){docs.set(p,v);L.push([p,v]);ch.add(p.split('/')[0])}else if(o.t>v.t)ours=true}
  for(const[p,v]of docs)if(v.t>1&&!(p in b.docs))ours=true;if(L.length)await keep(L);if(await settle())ours=true;ch.forEach(fire);return ours}
async function pull(){const r=await call('/contents/'+FILE,{headers:etag?{'If-None-Match':etag}:{}});if(r.status===304)return false;if(r.status===404){sha=etag=null;return docs.size>0}if(!r.ok)throw r;
  const j=await r.json();let s;if(j.content)s=dec(j.content);else{const x=await call('/contents/'+FILE,{headers:{Accept:'application/vnd.github.raw+json'}});if(!x.ok)throw x;s=await x.text()}
  const ours=await merge(JSON.parse(s));sha=j.sha;etag=r.headers.get('etag');return ours}
async function push(){const r=await call('/contents/'+FILE,{method:'PUT',body:JSON.stringify({message:'Save',content:enc(JSON.stringify(bundle(),null,1)),...(sha?{sha}:{})})});if(!r.ok)throw r;sha=(await r.json()).content.sha;etag=null}
async function sync(){if(!cfg||busy)return;busy=true;clearTimeout(timer);const mine=cfg;
  try{for(let i=0;;i++){const ours=await pull();if(cfg!==mine)return;if(!dirty&&!ours)break;dirty=false;try{await push();break}catch(e){dirty=true;if(i<3&&(e.status===409||e.status===422))continue;throw e}}
    if(!dirty)mark(false);status('Synced')}
  catch(e){status(e.status===401?'GitHub refused the key. Make a new one under Sync.':e.status===403||e.status===429?'GitHub asks to wait a little':e.status===404?'The key cannot write to that repository':e.message==='other'?'That file belongs to another app. Sync is stopped.':navigator.onLine?'Could not reach GitHub, will try again':'Offline, saved on this device');if(e.message==='other'){cfg=null}}
  finally{busy=false;if(cfg)timer=setTimeout(()=>document.hidden||sync(),dirty?6000:20000)}}
const soon=()=>{if(!cfg)return;status('Saving');clearTimeout(timer);timer=setTimeout(sync,1200)};
addEventListener('visibilitychange',()=>{if(!document.hidden)load().then(sync,()=>{});else if(dirty)sync()});addEventListener('online',()=>sync());
async function connect(repo,token){repo=repo.trim().replace(/^https?:\/\/github\.com\//,'').replace(/(\.git)?\/*$/,'');const c={repo,token:token.trim()};
  if(!/^[\w.-]+\/[\w.-]+$/.test(repo))throw'Write the repository as yourname/evaluate-data.';
  let r;try{r=await call('',{},c)}catch{throw'GitHub cannot be reached right now.'}
  if(r.status===401)throw'GitHub does not recognise that key. Copy it again.';if(!r.ok)throw'That key cannot see '+repo+'. Check the name, and that the key was made for this repository.';
  if(!(await r.json()).private)throw repo+' is public, so anyone could read your answers. Use a private one.';
  r=await call('/contents/',{},c);if(r.ok){const L=(await r.json()).map(x=>x.name),odd=L.filter(n=>n!==FILE&&!/^(readme|license|\.gitignore)/i.test(n));
    if(!L.includes(FILE)&&odd.length)throw`${repo} already holds something else (${odd.slice(0,3).join(', ')}). It may belong to another of your apps, so nothing was touched. Use a new, empty repository.`}
  else if(r.status!==404)throw'That repository could not be read.';
  cfg=c;etag=sha=null;try{localStorage.setItem(KEY,JSON.stringify(c))}catch{}status('Saving');await sync();if(state!=='Synced'){const m=state;disconnect();throw m}}
const disconnect=()=>{cfg=null;clearTimeout(timer);try{localStorage.removeItem(KEY)}catch{}status('Only on this device')};
const note=async(p,d)=>{const o=docs.get(p);if(!o||o.x)return;const n={d,t:o.t};docs.set(p,n);await keep([[p,n]])}; // sentence vectors: kept here, never sent
// everything a second device needs, carried in the part of the address that is never sent to a server
const pass=()=>cfg&&location.origin+location.pathname+'#link='+btoa(JSON.stringify([cfg.repo,cfg.token])).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const readPass=h=>{const m=/^#link=([\w-]+)$/.exec(h);if(!m)return null;try{const[repo,token]=JSON.parse(atob(m[1].replace(/-/g,'+').replace(/_/g,'/')));return typeof repo==='string'&&/^[\w.-]+\/[\w.-]+$/.test(repo)&&typeof token==='string'?{repo,token}:null}catch{return null}};
return{db,files,note,pass,readPass,connect,disconnect,sync,ready,get repo(){return cfg?.repo},get state(){return state},set onstatus(f){tell=f},
  backup:()=>JSON.stringify(bundle()),restore:async s=>{let b;try{b=JSON.parse(s)}catch{throw'That is not a backup file.'}try{await merge(b)}catch{throw'That file belongs to another app, so nothing was changed.'}dirty=true;mark(true);soon()}}})();
