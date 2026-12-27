// The screens of Evaluate.
{
const $=s=>document.querySelector(s),V=$('#v');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const NS='evaluate:';
const LS={get(k){k=NS+k;try{return localStorage.getItem(k)}catch{return null}},set(k,v){k=NS+k;try{v==null?localStorage.removeItem(k):localStorage.setItem(k,v)}catch{}}};
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const mean=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:0,pc=x=>Math.round(x*100);
const day=t=>new Date(t).toLocaleDateString(undefined,{day:'numeric',month:'short'});
const today=()=>{const d=new Date;return new Date(d.getFullYear(),d.getMonth(),d.getDate())};
const LBL={1:'Got it',.5:'Nearly',0:'Missing'},CL={1:'g',.5:'n',0:'m'};
const D={chapters:{},questions:{},results:{},exams:{},later:{},run:{},recipes:{},settings:{},terms:{}};
let db=null,ready=false,late=false,view='home',ch=LS.get('ch'),cur=null,res=null,edit=null,draft=null,busy='',gl={edit:null,a:'The velocity is zero at the top.',b:'The acceleration is zero at the top.',s:''},catEdit=null,offer=null,qr='',how=false;

/* ---------- saving and syncing ---------- */
const regloss=c=>{if(c==='terms')Gloss.set(Object.entries(D.terms))};
const put=async(c,id,d)=>{D[c][id]=d;regloss(c);if(!db)return;try{await db.doc(c+'/'+id).set(d)}catch(e){toast(e.code==='quota_exceeded'?'Storage is full, so this was not saved.':'Not saved. Check your connection, then try again.')}};
const del=async(c,id)=>{delete D[c][id];regloss(c);if(db)try{await db.doc(c+'/'+id).delete()}catch{toast('Could not delete that. Try again.')}};
let tt,back=null;const toast=(m,undo)=>{const t=$('#toast');t.textContent=m;if(undo){const b=document.createElement('button');b.dataset.a='undo';b.textContent='Undo';t.append(b)}t.hidden=false;clearTimeout(tt);tt=setTimeout(()=>t.hidden=true,undo?9000:3500)};
// deletes one or many things, and can bring them all back
async function trash(L,what){L=L.filter(([c,id])=>D[c][id]);back=L.map(([c,id])=>[c,id,D[c][id]]);for(const[c,id]of L)await del(c,id);toast(what+' deleted.',true)}
const typing=()=>['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName);
async function connect(){
  db=BPA.db;
  const got=new Set,names=Object.keys(D);const tm=setTimeout(()=>{late=true;if(!ready)render()},10000);
  for(const c of names)db.collection(c).onSnapshot(s=>{D[c]=Object.fromEntries(s.docs.map(d=>[d.id,d.data()]));regloss(c);
    if(!s.metadata.fromCache)got.add(c);if(got.size===names.length||s.docs.length&&c==='questions')ready=true;
    if(got.size===names.length){clearTimeout(tm);late=false}
    if(['home','later','build','words'].includes(view)&&!gl.edit&&!edit&&!catEdit&&!draft&&!typing()&&!busy&&!V.querySelector('.arm'))render()},()=>{clearTimeout(tm);late=true;if(!ready)render()});
}

/* ---------- the meaning engine, kept on this device after the first load ---------- */
const FILES=[['vocab.json',700000],['words.bin',15152176],['layers.bin',21838848]];let eng=null,engMsg='';
const cache=BPA.files;
const say=m=>{engMsg=m;const s=$('#eng');if(s)s.textContent=m};
function loadEngine(){return eng||(eng=(async()=>{const tot=FILES.reduce((a,f)=>a+f[1],0);let done=0;const out=[];
  for(const[n]of FILES){let b=await cache.get(n+'1');
    if(!b){const r=await fetch(n);if(!r.ok)throw Error(n);const rd=r.body.getReader(),parts=[];for(;;){const{done:e,value}=await rd.read();if(e)break;parts.push(value);done+=value.length;say(`Fetching the meaning engine: ${Math.round(done/1e6)} of ${Math.round(tot/1e6)} MB, once per device.`)}
      b=await new Blob(parts).arrayBuffer();cache.set(n+'1',b)}
    out.push(b)}
  Engine.init(JSON.parse(new TextDecoder().decode(out[0])),out[2],out[1]);say('');return true})().catch(e=>{eng=null;say('The meaning engine could not load here.');throw e}))}
const memo=new Map;const emb=async t=>{if(!memo.has(t))memo.set(t,await Engine.embed(t));return memo.get(t)};
const lines=p=>[[p.k,...(p.say||[])],p.trap||[]];
const sig=q=>{let h=7;for(const c of JSON.stringify(q.pts.map(lines)))h=(h*31+c.charCodeAt(0))|0;return h};
const pack=L=>{const a=new Int8Array(L.length*384);L.forEach((v,i)=>v.forEach((x,k)=>a[i*384+k]=Math.max(-127,Math.min(127,Math.round(x*400)))));let s='';for(const b of new Uint8Array(a.buffer))s+=String.fromCharCode(b);return btoa(s)};
const unpack=s=>{const a=Int8Array.from(atob(s),c=>c.charCodeAt(0)),o=[];for(let i=0;i<a.length;i+=384){const v=Float32Array.from(a.subarray(i,i+384));let n=0;for(const x of v)n+=x*x;n=Math.sqrt(n);o.push(v.map(x=>x/n))}return o};
async function vectors(id){const q=D.questions[id];let L;
  if(q.vec&&q.vs===sig(q))L=unpack(q.vec);
  else{L=[];for(const t of q.pts.flatMap(p=>lines(p).flat()))L.push(await emb(t));D.questions[id]={...q,vec:pack(L),vs:sig(q)};await BPA.note('questions/'+id,D.questions[id])}
  let i=0;return q.pts.map(p=>{const[a,b]=lines(p);return{ok:L.slice(i,i+=a.length),no:L.slice(i,i+=b.length)}})}
const active=()=>D.recipes[D.settings.main?.recipe]||Lab.STD;
const needsModel=r=>r.src==='model';
async function phrases(id,r){const q=D.questions[id],k='q:'+id+':'+[r.src,r.layer,r.pool,r.dims,r.unit].join(),g=sig(q);let c=memo.get(k)||await cache.get(k);
  if(c?.g!==g){const L=[];for(const t of q.pts.flatMap(p=>lines(p).flat()))L.push(await Lab.vec(t,r));c={g,L};cache.set(k,c)}memo.set(k,c);
  let i=0;return q.pts.map(p=>{const[a,b]=lines(p);return{ok:c.L.slice(i,i+=a.length),no:c.L.slice(i,i+=b.length)}})}
// the glossary writes extra phrases for key points that have fewer than three of yours
const helped=p=>(p.say||[]).filter(Boolean).length<3?Gloss.grow(p.k):{ok:[],no:[]};
async function withWords(id,r,P){const q=D.questions[id],G=q.pts.map(helped),all=G.flatMap(g=>[...g.ok,...g.no]),k='g:'+id+':'+(r.id==='std'?'std':[r.src,r.layer,r.pool,r.dims,r.unit].join()),g=JSON.stringify(all);
  let c=memo.get(k)||await cache.get(k);if(c?.g!==g){const L=[];for(const t of all)L.push(r.id==='std'?await emb(t):await Lab.vec(t,r));c={g,L};if(all.length)cache.set(k,c)}memo.set(k,c);
  let i=0;return q.pts.map((p,j)=>{const[a,b]=lines(p),T=L=>L.map(Gloss.find);return{T:Gloss.find(p.k),ok:[...P[j].ok,...c.L.slice(i,i+=G[j].ok.length)],okT:T([...a,...G[j].ok]),no:[...P[j].no,...c.L.slice(i,i+=G[j].no.length)],noT:T([...b,...G[j].no])}})}
async function byMeaning(id,text){const q=D.questions[id];if(!text.trim())return q.pts.map(()=>({v:0,s:0,text:''}));const U=units(text),r=active();for(const u of U)u.T=Gloss.find(u.text);
  if(r.id==='std'){const P=await withWords(id,r,await vectors(id));for(const u of U)u.v=await emb(u.text);return score(U,P,Engine.cos)}
  const P=await withWords(id,r,await phrases(id,r));for(const u of U)u.v=await Lab.vec(u.text,r);return score(U,P,Lab.sim(r))}

/* ---------- Claude as second examiner ---------- */
const second=()=>false;
const forClaude=r=>{const q=D.questions[r.id];return`You are a fair, exact examiner. Judge the meaning of my answer, not the wording. For each key point say: got it, nearly, or missing, and why in one short sentence. Then ask me one question that tests the same idea in a completely different domain.\n\nQuestion: ${q.q}\nKey points:\n${q.pts.map(p=>'- '+p.k).join('\n')}\nMy answer: ${r.text}`};
const courseAsk=`Below is part of my course. Find every idea I must understand and write open questions for them (4 to 12, no multiple choice), covering the whole text. Prefer "why" and "what happens if" over definitions, and make the last one apply the idea to a completely different domain. Write in the language of the text. For each: "q" the question, "t" a short topic name, "m" a correct full answer of 2 to 4 sentences, "pts" 1 to 4 key points; each has "k" (the idea, short), "say" (4 short everyday ways a student might say it, at least one in French and one in English), "trap" (1 to 2 short wrong statements students often make about it).
Then list the 5 to 25 technical words of this text for my glossary. For each: "name", "def" (its meaning in one simple sentence), "syn" (words that mean the same, in French and English; end a word with * to accept every ending), "not" (names of other words in your list that students mix up with it).
Reply with only this JSON: {"questions":[{"q":"","t":"","m":"","pts":[{"k":"","say":[""],"trap":[""]}]}],"words":[{"name":"","def":"","syn":[""],"not":[""]}]}

My course:
`;
const copy=async t=>{try{await navigator.clipboard.writeText(t);return true}catch{toast('Copying was blocked by the browser.')}};
async function grade(items,step){ // both examiners; returns rows
  let rows=null,err=false;
  try{if(needsModel(active()))await loadEngine();rows=[];for(const[i,it]of items.entries()){step?.(`Comparing meanings, answer ${i+1} of ${items.length}.`);const s=await byMeaning(it.id,it.text);rows.push({...it,p:s.map(x=>({v:x.v,s:Math.min(1,x.s),said:x.text,warn:x.warn||'',mix:x.mix||null}))})}}
  catch(e){console.error(e);err=true;rows=items.map(it=>({...it,p:D.questions[it.id].pts.map(()=>({v:0,s:null,said:'',warn:''}))}))}
  step?.('',rows);let note='';
  if(err)note='The meaning engine could not load here. Compare with the model answer and mark each point yourself.';
  return{rows,note,err}}
const saveRow=r=>{const o=D.results[r.id],p=mean(r.p.map(x=>x.v)),same=o&&o.at===r.at;return put('results',r.id,{ch:D.questions[r.id].ch,v:r.p.map(x=>x.v),text:r.text.slice(0,6000),at:r.at,hist:[...(o?.hist||[]).slice(same?0:-29,same?-1:undefined),{at:r.at,p}]})};

/* ---------- numbers ---------- */
const chs=()=>Object.entries(D.chapters).sort((a,b)=>(a[1].n||0)-(b[1].n||0));
const kids=c=>chs().filter(([,x])=>(D.chapters[x.parent]?x.parent:null)===c).map(x=>x[0]);
const chain=c=>{const L=[];while(D.chapters[c]&&!L.includes(c)){L.unshift(c);c=D.chapters[c].parent}return L};
const under=(c,L=[])=>{if(!L.includes(c)){L.push(c);kids(c).forEach(k=>under(k,L))}return L};
const pathOf=(c,from)=>{const L=chain(c),i=L.indexOf(from);return L.slice(i<0?0:i+1).map(x=>D.chapters[x].name).join(' › ')};
const qsIn=c=>Object.entries(D.questions).filter(([,q])=>q.ch===c).sort((a,b)=>(a[1].n||0)-(b[1].n||0)).map(x=>x[0]);
const qsOf=c=>under(c).flatMap(qsIn);
const tree=(skip,c=null,d=0)=>kids(c).filter(k=>!skip||!skip.includes(k)).flatMap(k=>[[k,d],...tree(skip,k,d+1)]);
const opts=(sel,skip)=>tree(skip).map(([id,d])=>`<option value="${id}" ${id===sel?'selected':''}>${'\u00a0\u00a0\u00a0'.repeat(d)}${esc(D.chapters[id].name)}</option>`).join('');
const vOf=id=>{const r=D.results[id],q=D.questions[id];return r&&r.v.length===q.pts.length?r.v:null};
const known=c=>mean(qsOf(c).map(id=>mean(vOf(id)||[0])));
const exs=c=>Object.entries(D.exams).map(([id,e])=>({...e,id})).filter(e=>e.ch===c).sort((a,b)=>a.at-b.at);
const weakest=(c,not)=>qsOf(c).filter(i=>i!==not).sort((a,b)=>{const f=i=>vOf(i)?1+mean(vOf(i)):0;return f(a)-f(b)||(D.results[a]?.at||0)-(D.results[b]?.at||0)})[0];
const dots=(v,n)=>`<span class="dots" role="img" aria-label="${v?v.filter(x=>x===1).length+' of '+n+' key points':'not tried yet, '+n+' key points'}">${Array.from({length:n},(_,i)=>`<i class="${v?CL[v[i]]:''}"></i>`).join('')}</span>`;

/* ---------- screens ---------- */
const SCENE=`<svg viewBox="0 0 1200 430" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><defs>
<linearGradient id="a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d4676"/><stop offset=".55" stop-color="#5a86ab"/><stop offset="1" stop-color="#f6b5a4"/></linearGradient>
<linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d99a92"/><stop offset=".22" stop-color="#3f6d90"/><stop offset="1" stop-color="#17395c"/></linearGradient></defs>
<rect width="1200" height="320" fill="url(#a)"/><circle cx="930" cy="82" r="34" fill="#fff3e6"/><circle cx="918" cy="75" r="30" fill="#fffaf3"/>
<path d="M0 214q90-34 190-14 70-40 170-6 80-20 150 10 90 6 120 18H0zM1200 176q-90-26-170-4-60-26-130 2-70 0-100 18h400z" fill="#f9cdbd" opacity=".55"/>
<path d="M0 302q120-46 250-20 90-30 190 20v18H0z" fill="#6f91ad"/><rect y="318" width="1200" height="112" fill="url(#b)"/>
<path d="M560 326q40-54 120-70 60-46 150-44 100-8 160 40 90 14 130 74z" fill="#2a4d63"/><path d="M830 212q100-8 160 40 90 14 130 74H880q30-60-50-114z" fill="#1e3c52"/>
<g fill="#e7c9bd"><path d="M742 238V120h46v118zM806 240v-84h120v84zM944 246V94h54v152zM700 246v-54h34v54z"/></g>
<g fill="#a98a90"><path d="M770 238V120h18v118zM896 240v-84h30v84zM976 246V94h22v152zM722 246v-54h12v54z"/></g>
<g fill="#ff8a70"><path d="M734 122l31-62 31 62zM798 158l22-34h92l22 34zM934 96l37-76 37 76zM694 194l23-40 23 40z"/></g>
<g fill="#c9574a"><path d="M765 60l31 62h-22zM912 124l22 34h-34zM971 20l37 76h-26zM717 154l23 40h-15z"/></g>
<path d="M765 60V42l16 6-16 6M971 20V0l18 7-18 7" fill="#fff3e6" stroke="#fff3e6" stroke-width="2"/>
<g fill="#fff0b8"><path d="M757 176v-18a8 8 0 0116 0v18zM963 148v-20a8 8 0 0116 0v20zM963 196v-20a8 8 0 0116 0v20zM820 200v-18a8 8 0 0116 0v18zM850 240v-32a13 13 0 0126 0v32zM888 200v-18a8 8 0 0116 0v18zM711 222v-12a6 6 0 0112 0v12z"/></g>
<path d="M863 240q-6 44-40 52t-30 34h34q0-20 30-30t24-56z" fill="#e7c9bd"/>
<g fill="#2f6a62"><path d="M640 284q-8-40 14-60 22 20 14 60zM1036 276q-8-44 16-66 24 22 16 66z"/></g><g fill="#1f4c4d"><path d="M654 224q22 20 14 60h-10q6-34-4-60zM1052 210q24 22 16 66h-12q8-38-4-66z"/></g>
<path d="M760 338h70M790 352h150M850 368h60M930 340h50M880 386h90" stroke="#ffd9a8" stroke-width="4" stroke-linecap="round" opacity=".75"/>
<g class="boat"><path d="M392 366h112q-10 26-30 26h-54q-20 0-28-26z" fill="#7a3a35"/><path d="M448 366h56q-10 26-30 26h-26z" fill="#5a2827"/><path d="M446 360V286q44 28 50 74z" fill="#fff3e6"/><path d="M438 360v-58q-28 24-34 58z" fill="#f6b5a4"/></g></svg>`;
const NAV=[['home','Exam'],['build','Questions'],['words','Glossary'],['lab','Embeddings'],['later','Later'],['sync','Sync']];
function render(){
  if(!D.chapters[ch])ch=kids(null)[0]||null;
  $('#nav').innerHTML=NAV.map(([k,n])=>`<button data-a="go" data-k="${k}" aria-current="${view===k||(k==='home'&&['ask','exam','done'].includes(view))}">${n}${k==='later'&&Object.values(D.later).some(x=>!x.done)?` (${Object.values(D.later).filter(x=>!x.done).length})`:''}</button>`).join('');
  V.innerHTML=({home,ask,exam,done,build,later,sync,lab,words})[view]();if(view==='lab')drawLab();if(view==='words')tryWords();$('#nav [aria-current=true]')?.scrollIntoView({block:'nearest',inline:'nearest'});
  const a=$('#ans');if(a&&view==='ask')a.value=LS.get('d-'+cur)||'';if(a&&view==='exam')a.value=D.run.current?.a[D.run.current.i]||'';
}
const chip=k=>`<button data-a="ch" data-k="${k}" aria-pressed="${chain(ch).includes(k)}">${esc(D.chapters[k].name)}</button>`;
const pick=()=>[null,...chain(ch)].map((c,i)=>{const L=kids(c);return L.length?`<div class="chips${i?' sub':''}" role="group" aria-label="${i?'Subcategories of '+esc(D.chapters[c].name):'Categories'}">${L.map(chip).join('')}</div>`:''}).join('');
const grouped=row=>under(ch).map(c=>{const L=qsIn(c);return L.length?`${c===ch?(under(ch).length>1?'<h3>Not in a subcategory</h3>':''):`<h3>${esc(pathOf(c,ch))}</h3>`}<ul class="qs" style="margin:0">${L.map(row).join('')}</ul>`:''}).join('');
const alone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone;
const dl=()=>alone()?'':`<button class="go" data-a="install">Download the app</button>`;
const UA=navigator.userAgent;
const steps=()=>/iPhone|iPad/.test(UA)?'On this device, only Safari can do it: tap the Share button, then Add to Home Screen.':/Firefox/.test(UA)?'Firefox cannot install this app. Open this address in Chrome or Edge and press the button there.':/Android/.test(UA)?'Open the browser’s menu (the three dots), then tap Install app or Add to Home screen.':/Edg\//.test(UA)?'Open the menu (the three dots), then More tools, Apps, and Install this site as an app.':'Open the menu (the three dots), then Cast, save, and share, and Install page as app.';
const howTo=()=>!how?'':`<div class="sheet"><h2>${how==='wait'?'Getting ready':how==='ready'?'Ready':'Download the app'}</h2><p style="margin-top:8px">${how==='wait'?'Your browser allows this only after you have spent 30 seconds in the app. The button appears here by itself, in <b id="secs">30</b> seconds at most.':how==='ready'?'Press the button, then confirm in the window that opens.':'Your browser did not open its install window. The app may already be installed: look for Evaluate among your apps. If it is not there, install it from the browser. '+steps()}</p><div class="row" style="margin-top:12px">${how==='ready'?'<button class="go" data-a="install">Install now</button>':''}<button class="soft" data-a="howOff">Close</button></div></div>`;
const showHow=x=>{how=x;clearInterval(showHow.t);if(['home','sync'].includes(view)){render();scrollTo(0,0)}
  if(x==='wait'){let n=30;showHow.t=setInterval(()=>{const e=$('#secs');if(e)e.textContent=Math.max(0,--n);if(n<=0)showHow('steps')},1000)}};

function home(){
  const hero=`<header class="scene">${SCENE}<div class="txt band"><div class="in"><h1>Evaluate</h1><p>No choices to pick from. Write what you know, and see what is missing.</p>${dl()}</div></div></header>${how?`<div class="band"><div class="in" style="padding-top:24px">${howTo()}</div></div>`:''}`;
  if(!ch)return hero+`<div class="band"><div class="in head"><p>${ready?'No categories yet. Open Questions to make your first one.':late?'Your chapters cannot be reached yet. Reload the page.':'Opening your chapters…'}</p></div></div>`;
  const c=D.chapters[ch],Q=qsOf(ch),E=exs(ch),best=Math.max(0,...E.map(e=>e.pct)),run=D.run.current;
  const left=c.exam?Math.round((new Date(c.exam+'T00:00')-today())/864e5):null;
  return hero+`<div class="band"><div class="in head">${late?'<p>This may be out of date: your saved work cannot be reached right now.</p>':''}${pick()}
<div class="figs"><div><b>${pc(known(ch))}%</b><span>of the key points in ${esc(c.name)} held</span></div><div><b>${E.length?best+'%':'None yet'}</b><span>${E.length?'your best exam: the one to beat':'no exam to beat'}</span></div>
<div><b>${left==null?'No date':left<0?'Passed':left===0?'Today':left+(left===1?' day':' days')}</b><label for="date"><span>exam day</span></label><input type="date" id="date" value="${esc(c.exam||'')}" style="max-width:180px"></div></div>
<div class="row">${run&&run.q.every(i=>D.questions[i])?`<button class="go" data-a="resume">Continue your exam (${run.i+1} of ${run.q.length})</button><button class="line" data-a="drop">Drop it</button>`:Q.length?`<button class="go" data-a="next">Practise one question</button><button class="line" data-a="start" data-k="5">Quick exam, ${Math.min(5,Q.length)} questions</button>${Q.length>5?`<button class="line" data-a="start" data-k="99">Full exam, all ${Q.length}</button>`:''}`:'<p>Nothing in this category yet. Add some under Questions.</p>'}</div></div></div>
<div class="band"><div class="in stack">${Q.length?`<section class="sheet"><h2>What you hold so far</h2><p class="hint">Each circle is one key point: full when you said it, half when you nearly did, red when it was missing.</p><div class="qs">${grouped(i=>`<li><button data-a="ask" data-k="${i}"><span>${esc(D.questions[i].q)}</span>${dots(vOf(i),D.questions[i].pts.length)}</button></li>`)}</div></section>`:''}
${E.length?`<section class="sheet"><h2>You against your past self</h2><div class="hist">${E.slice(-12).map(e=>`<div class="${e.pct===best?'best':''}"><span>${day(e.at)}, ${e.rows.length} q.</span><u><i style="width:${e.pct}%"></i></u><b>${e.pct}%</b><button data-a="delx" data-k="${e.id}" aria-label="Delete the exam of ${day(e.at)}">Delete</button></div>`).join('')}</div></section>`:''}</div></div>`}
const park=()=>`<details><summary>A question is pulling you away? Park it</summary><p class="hint">Write it down, keep going, and climb that wall another day.</p><div class="row" style="margin-top:8px"><input id="park" aria-label="Question to park" placeholder="What does… really mean?" style="flex:1 1 220px;width:auto"><button class="soft" data-a="park">Park it</button></div></details>`;
const opt=()=>`<p class="status" id="eng" role="status">${esc(engMsg)}</p>`;
const shell=h=>`<div class="band"><div class="in stack" style="padding-top:24px"><section class="sheet">${h}</section></div></div>`;
function ask(){const q=D.questions[cur];if(!q){view='home';return home()}
  return shell(`<p class="hint">${esc(pathOf(q.ch))} · ${q.pts.length} key points to find</p><h2 class="ask">${esc(q.q)}</h2>
<textarea id="ans" class="page" rows="8" aria-label="Your answer" placeholder="Your own words, English or French, spelling doesn’t matter." ${res?'readonly':''}></textarea>
${res?result(res.rows[0],0)+`<div class="row"><button class="go" data-a="next">Next question</button><button class="soft" data-a="again">Try this one again</button>${res.rows[0].text.trim()?'<button class="soft" data-a="cpAns">Copy for Claude to double-check</button><button class="soft" data-a="seeMap">See it on the meaning map</button>':''}</div>`:
`<div class="row" style="margin-top:14px"><button class="go" data-a="grade">Grade my answer</button><button class="soft" data-a="giveup">I don’t know, show me</button></div>${opt()}`}${park()}`)}
function result(r,n){const q=D.questions[r.id],got=r.p.filter(x=>x.v===1).length;
  return`<p class="big" style="margin-top:18px">${got} of ${q.pts.length}</p><p class="hint">key points said, marked with ${esc(active().name)}${res.wait?'. '+esc(res.wait):res.note?'. '+esc(res.note):''}</p>
<ul class="pts">${r.p.map((p,i)=>`<li class="${CL[p.v]}"><span class="st">${LBL[p.v]}</span> · ${esc(q.pts[i].k)}${p.said&&p.s>=.35?`<q>${esc(p.said)}</q>`:''}${p.why?`<p style="margin-top:4px">${esc(p.why)}</p>`:''}
${p.s>=.2&&!p.warn&&r.text.trim()?`<div class="near"><span>Closeness in meaning</span><u><i style="width:${pc(Math.max(0,p.s))}%"></i></u><span>${Math.max(0,p.s).toFixed(2)}</span></div>`:''}
${p.mix&&p.v<1?`<p class="warn">You wrote “${esc(p.mix[0].toLowerCase())}” in “${esc(p.mix[2])}”, but this point is about “${esc(p.mix[1].toLowerCase())}”.</p>`:p.warn&&p.v<1?`<p class="warn">Careful: “${esc(p.warn)}” sounds like a common mistake.</p>`:''}${p.v<1&&!res.wait&&r.text.trim()?`<button data-a="did" data-n="${n}" data-i="${i}">I did say this. Count it and learn my wording</button>`:''}</li>`).join('')}</ul>
${r.mistake?`<p class="warn"><b>To correct:</b> ${esc(r.mistake)}</p>`:''}<details ${got<q.pts.length&&!res.wait?'open':''}><summary>A full answer</summary><p>${esc(q.m)}</p></details>${r.next?`<details><summary>The same idea in another world</summary><p>${esc(r.next)}</p></details>`:''}`}
function exam(){const r=D.run.current;if(!r){view='home';return home()}const q=D.questions[r.q[r.i]];
  if(busy)return shell(`<h2>Marking your exam</h2><p class="status" id="step" role="status">${esc(busy)}</p>${opt()}`);
  return shell(`<p class="hint">Question ${r.i+1} of ${r.q.length}. Marks come at the end.</p><div class="bar"><i style="width:${r.i/r.q.length*100}%"></i></div><h2 class="ask">${esc(q.q)}</h2>
<textarea id="ans" class="page" rows="8" aria-label="Your answer" placeholder="Your own words, English or French."></textarea>
<div class="row" style="margin-top:14px"><button class="go" data-a="fwd">${r.i+1<r.q.length?'Next question':'Hand in my exam'}</button>${r.i?'<button class="soft" data-a="back">Back</button>':''}<button class="soft" data-a="pause">Pause</button></div>${opt()}${park()}`)}
function done(){const{rows,pct,prev}=res;return shell(`<p class="hint">Exam result${res.note?'. '+esc(res.note):''}</p><p class="big">${pct}%</p><p style="margin:8px 0 4px;font-size:18px">${prev==null?'Your first mark. Next time, this is the one to beat.':pct>prev?`You beat your past self by ${pct-prev} points.`:pct===prev?'Level with your best. One more key point would do it.':`Your best is still ${prev}%. You were ${prev-pct} points away.`}</p>
${rows.map((r,n)=>`<details><summary><span style="flex:1">${esc(D.questions[r.id].q)}</span>${dots(r.p.map(x=>x.v),r.p.length)}</summary><p class="hint">You wrote</p><p style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(r.text||'Nothing')}</p>${result(r,n)}</details>`).join('')}<div class="row" style="margin-top:16px"><button class="go" data-a="go" data-k="home">Back to the exam hall</button></div>`)}
function build(){
  if(edit)return editor();const c=D.chapters[ch],sub=ch?under(ch).length-1:0,n=ch?qsOf(ch).length:0;
  return`<div class="band"><div class="in head"><h1 style="font-size:clamp(30px,5vw,42px)">Your questions</h1>${pick()}<div class="row"><input id="newch" placeholder="New name, for example Thermodynamics" aria-label="Name of the new category" style="flex:1 1 240px;width:auto;max-width:420px"><button class="line" data-a="addch">Add category</button>${ch?`<button class="line" data-a="addsub">Add inside ${esc(c.name)}</button>`:''}</div></div></div>
<div class="band"><div class="in stack">${ch?`<section class="sheet"><h2>${esc(pathOf(ch))}</h2>
${catEdit?`<div class="form"><label for="cn">Name<input id="cn" value="${esc(c.name)}"></label><label for="cp">Inside<select id="cp"><option value="">Nothing, a main category</option>${opts(c.parent,under(ch))}</select></label><div class="row"><button class="go" data-a="catSave">Save</button><button class="soft" data-a="catOff">Cancel</button></div></div>`
:`<div class="row" style="margin-top:12px"><button class="go" data-a="edit" data-k="">Write a question</button><button class="soft" data-a="catOn">Rename or move</button><button class="soft" data-a="delch" data-sure="Tap again: ${sub?sub+(sub>1?' subcategories':' subcategory')+' and ':''}${n} question${n===1?'':'s'} go too">Delete category</button></div>`}
<div class="qs">${grouped(i=>`<li class="two"><button data-a="edit" data-k="${i}"><span>${esc(D.questions[i].q)}</span></button><button class="soft" data-a="delq" data-k="${i}" aria-label="Delete the question ${esc(D.questions[i].q)}">Delete</button></li>`)||'<p class="hint" style="padding:12px 0">No questions yet.</p>'}</div></section>
<section class="sheet"><h2>Make questions from your course</h2><p class="hint" style="margin-top:6px">Copy the instructions, paste them in Claude followed by your chapter, then bring the answer back here. Claude writes the questions and the words for your glossary.</p>
${draft?`<div class="form">${draft.map((q,i)=>`<label class="row" style="flex-wrap:nowrap;align-items:flex-start;font-weight:400"><input type="checkbox" data-d="${i}" checked style="flex:none;width:22px;height:22px;margin-top:2px"><span><b>${esc(q.q)}</b><br><small>${q.pts.map(p=>esc(p.k)).join(' · ')}</small></span></label>`).join('')}${draft.words.length?`<p><b>Words for your glossary</b></p>${draft.words.map((w,i)=>`<label class="row" style="flex-wrap:nowrap;align-items:flex-start;font-weight:400"><input type="checkbox" data-w="${i}" checked style="flex:none;width:22px;height:22px;margin-top:2px"><span><b>${esc(w.name)}</b>${Gloss.byName(w.name)?' <small>already there, new synonyms are added</small>':''}<br><small>${esc(w.def)}</small></span></label>`).join('')}`:''}<div class="row"><button class="go" data-a="keep">Add the ticked ones</button><button class="soft" data-a="toss">Throw them away</button></div></div>`
:`<div class="form"><div><button class="soft" data-a="cpCourse">Copy the instructions</button></div><textarea id="paste" rows="6" aria-label="Claude’s answer" placeholder="Paste Claude’s answer here"></textarea><div><button class="go" data-a="mk">Read the questions</button></div></div>`}</section>`:''}</div></div>`}
function editor(){const q=edit.d;return shell(`<h2>${edit.id?'Edit question':'New question'}</h2><div class="form">
<label for="eq">Question<textarea id="eq" rows="2">${esc(q.q)}</textarea></label><label for="et">Category<select id="et">${opts(q.ch||ch)}</select></label><label for="em">A full answer <small>shown after you try</small><textarea id="em" rows="4">${esc(q.m)}</textarea></label>
<h3 style="font-size:22px">Key points</h3><p class="hint">One idea per point. Your glossary writes the other ways to say it and the mistakes.</p>${q.pts.map((p,i)=>`<div class="pt"><label for="k${i}">Point ${i+1}<input id="k${i}" data-p="k" value="${esc(p.k)}"></label><div data-chips="${i}">${chipsOf(p.k)}</div><details><summary>Your own phrases, optional${(p.say?.length||0)+(p.trap?.length||0)?` (${(p.say?.length||0)+(p.trap?.length||0)})`:''}</summary><div class="form" style="margin-top:0"><div data-auto="${i}">${autoList(p)}</div><label for="s${i}">Other ways to say it <small>one per line; three or more replace the automatic ones</small><textarea id="s${i}" rows="3">${esc((p.say||[]).join('\n'))}</textarea></label><label for="r${i}">Common mistakes <small>one per line; these never count</small><textarea id="r${i}" rows="2">${esc((p.trap||[]).join('\n'))}</textarea></label></div></details>${q.pts.length>1?`<button class="soft" data-a="rmp" data-i="${i}">Remove point ${i+1}</button>`:''}</div>`).join('')}
<div class="row"><button class="soft" data-a="addp">Add a key point</button></div><div class="row"><button class="go" data-a="saveq">Save question</button><button class="soft" data-a="cancel">Cancel</button>${edit.id?`${D.results[edit.id]?'<button class="soft" data-a="delr">Clear its score</button>':''}<button class="soft" data-a="delq" data-k="${edit.id}">Delete question</button>`:''}</div></div>`)}
const readEd=()=>{const L=s=>$(s).value.split('\n').map(x=>x.trim()).filter(Boolean);edit.d={...edit.d,q:$('#eq').value.trim(),ch:$('#et').value,m:$('#em').value.trim(),pts:edit.d.pts.map((_,i)=>({k:$('#k'+i).value.trim(),say:L('#s'+i),trap:L('#r'+i)}))}};
function later(){const L=Object.entries(D.later).sort((a,b)=>!!a[1].done-!!b[1].done||b[1].at-a[1].at);
  return shell(`<h2>Parked for later</h2><p class="hint" style="margin-top:6px">The walls you chose not to climb mid-lesson. Take one when you feel like it.</p><div class="row" style="margin-top:14px"><input id="park" aria-label="Question to park" placeholder="What does quantified really mean?" style="flex:1 1 220px;width:auto"><button class="go" data-a="park">Park it</button></div>
<ul class="qs">${L.map(([id,x])=>`<li class="row" style="padding:8px 0;flex-wrap:nowrap"><input type="checkbox" data-l="${id}" ${x.done?'checked':''} style="flex:none;width:22px;height:22px" aria-label="Answered"><span style="flex:1;${x.done?'text-decoration:line-through;color:var(--mut)':''}">${esc(x.text)}${x.from?`<br><small class="hint">while on: ${esc(x.from)}</small>`:''}</span><button class="soft" data-a="dell" data-k="${id}" style="display:block;width:auto;padding:9px 14px">Delete</button></li>`).join('')||'<li class="hint" style="padding:14px 0">Nothing parked.</li>'}</ul>`)}

const short=()=>`<span id="st">${esc(BPA.state)}</span>`;
const qrSvg=()=>{const c=qrcode(0,'L');c.addData(BPA.pass());c.make();return c.createSvgTag(4,16)};
function sync(){if(offer)return shell(`<h2>Connect this device?</h2><p style="margin-top:10px">It will sync with <b>${esc(offer.repo)}</b>. Say yes only if this is your own repository.</p><div class="row" style="margin-top:16px"><button class="go" data-a="take">Connect</button><button class="soft" data-a="leave">No</button></div><p class="status" id="linkmsg" role="status"></p>`);
  return(how?shell(howTo().replace('class="sheet"','')):'')+shell(`<h2>Phone and laptop</h2><p style="margin-top:8px"><b>${short()}</b>${BPA.repo?` with ${esc(BPA.repo)}`:''}</p>
${BPA.repo?`<p class="hint" style="margin-top:6px">What you do here reaches your other devices in about 20 seconds while they are open.</p>${qr?`<div class="qr">${qrSvg()}</div><p>Point your phone’s camera at the code and open the link. Then tap Connect on the phone.</p><p class="warn">The code contains your key. Show it only to your own phone, and don’t send a picture of it. It hides by itself after two minutes.</p><div class="row" style="margin-top:12px"><button class="soft" data-a="qrOff">Hide the code</button></div>`:''}<div class="row" style="margin-top:14px">${qr?'':'<button class="go" data-a="qrOn">Connect my phone with a QR code</button>'}<button class="soft" data-a="syncNow">Sync now</button><button class="soft" data-a="unlink">Stop syncing this device</button></div>`
:`<p style="margin-top:12px"><b>Already connected on another device?</b> Open Sync there, show the QR code, and scan it with this device’s camera. Nothing to type.</p><h3 style="font-size:22px;margin-top:20px">First device</h3><ol style="padding-left:20px;margin:14px 0;display:grid;gap:10px"><li><a href="https://github.com/new?name=evaluate-data&visibility=private" target="_blank" rel="noopener">Create a private repository</a> named evaluate-data. Leave it empty. Once is enough for all your devices.</li><li><a href="https://github.com/settings/personal-access-tokens/new?name=Evaluate&contents=write&expires_in=366" target="_blank" rel="noopener">Make a key for it</a>. Under Repository access, choose <b>Only select repositories</b> and pick only evaluate-data. Under Permissions, Contents must be Read and write.</li><li>Fill in both boxes below.</li></ol>
<div class="form"><label for="repo">Private repository<input id="repo" placeholder="yourname/evaluate-data" autocapitalize="off" autocomplete="off" spellcheck="false"></label><label for="key">Key <small>stays on this device</small><input id="key" type="password" autocomplete="off"></label><div><button class="go" data-a="link">Connect</button></div><p class="status" id="linkmsg" role="status"></p></div>`}
${alone()?'':`<div class="row" style="margin-top:14px"><button class="soft" data-a="install">Download the app</button></div>`}<details><summary>Backup file</summary><div class="row"><button class="soft" data-a="save">Save a backup</button><label class="row" style="font-weight:400">Restore one <input type="file" id="restore" accept=".json,application/json" style="width:auto"></label></div></details>
<p class="hint" style="margin-top:14px">This app keeps its own storage and its own repository. It refuses files and repositories that belong to another app.</p>`)}

/* ---------- the embeddings screen ---------- */
const lb={r:{...Lab.STD},a:'The velocity is zero at the top.',b:'La vitesse est nulle au sommet.',out:null,res:null,std:null,q:null,say:'',map:null,tip:'',msg:''};
const SRC=[['model','Meaning','A small language model that has read millions of sentences'],['words','Words','Counts which words are there, nothing more'],['letters','Letters','Counts groups of three letters, so typos hurt less']];
const seg=(k,L,v)=>`<div class="seg" role="group">${L.map(([x,n])=>`<button data-a="part" data-k="${k}" data-x="${x}" aria-pressed="${String(v)===String(x)}">${n}</button>`).join('')}</div>`;
const num=x=>Math.abs(x)>=100?x.toFixed(0):Math.abs(x)>=10?x.toFixed(1):x.toFixed(3);
const verdict=(x,r)=>{const l=Lab.level(r)(x);return l>=.6-1e-9?'Got it':l>=.5-1e-9?'Nearly':'Missing'};
const COL=['#0c7a5a','#1d66a8','#8a5a00','#7a3a8c','#a8456b','#44606f'];
const describe=r=>`${{model:`Meaning, layer ${r.layer}, ${{mean:'average',first:'first piece',max:'strongest'}[r.pool]}${r.dims<384?`, ${r.dims} numbers`:''}`,words:'Words',letters:'Letters'}[r.src]}${r.unit?'':', real lengths'}. ${esc(r.f)}`;
function lab(){if(Lab.ready&&lb.ver!==Gloss.ver)retest();const r=lb.r,use=active(),t=lb.res,L=[['std',{...Lab.STD,acc:lb.std?.acc}],...Object.entries(D.recipes).sort((a,b)=>b[1].at-a[1].at).map(([k,x])=>[k,{...x,acc:lb.accs?.[k]??x.acc}])];
  let bad='';try{Lab.compile(r.f)}catch(e){bad=String(e)}const F=Lab.FORMULAS.find(x=>x[1]===r.f);
  return`<div class="band"><div class="in head"><h1 style="font-size:clamp(30px,5vw,42px)">Embeddings</h1><p style="max-width:62ch">An embedding turns a sentence into a list of numbers. When two lists are close, the sentences mean nearly the same thing. Here you build that list, choose what “close” means, and see how well it marks.</p></div></div>
<div class="band"><div class="in stack">
<section class="sheet"><h2>Build your embedding</h2>
<div class="bench" style="margin-top:14px" aria-live="polite">${t?`<span class="big">${t.acc}%</span><span><b>${t.ok} of ${t.n} key points marked right</b><br>${lb.std?`The standard one gets ${lb.std.acc}%. Without your glossary, this one gets ${lb.bare}%. `:''}<span class="more">${t.given} given by mistake, ${t.missed} missed, ${t.half} half right.</span></span>`:bad?`<span class="big">?</span><span>${esc(bad)}</span>`:`<span class="big">?</span><span><button class="go" data-a="bench">Test it</button><br><span id="labmsg">${esc(lb.msg)||'Fetches 7 MB of test answers, once per device.'}</span></span>`}</div>
<div class="form"><div><label>1. What it looks at</label>${seg('src',SRC,r.src)}<p class="hint" style="margin-top:6px">${SRC.find(x=>x[0]===r.src)[2]}.</p></div>
${r.src==='model'?`<div><label for="rl">2. How deep to read: layer ${r.layer} of 12 <small>early layers see words, late ones see meaning</small></label><input type="range" id="rl" data-r="layer" min="1" max="12" step="1" value="${r.layer}"></div>
<div><label>3. How to sum up the sentence</label>${seg('pool',[['mean','Average of all pieces'],['max','Strongest value'],['first','First piece only']],r.pool)}</div>
<div><label>4. How many numbers to keep</label>${seg('dims',[8,32,64,128,256,384].map(x=>[x,x]),r.dims)}</div>`:''}
<div><label>${r.src==='model'?5:2}. Arrow length</label>${seg('unit',[[true,'Make every arrow length 1'],[false,'Keep the real lengths']],r.unit)}</div>
<div><label>${r.src==='model'?6:3}. How to compare two arrows</label>${seg('f',Lab.FORMULAS.map(x=>[x[1],x[0]]),r.f)}<label for="rf" style="margin-top:12px">Formula <small>change it as you like; bigger must mean closer</small></label><input id="rf" class="mono" data-r="f" value="${esc(r.f)}" autocapitalize="off" autocomplete="off" spellcheck="false">
<p class="hint" style="margin-top:6px">${bad?`<b style="color:var(--bad)">${esc(bad)}</b>`:F?F[2]+'.':'Your own formula.'} You can use <code>dot</code>, <code>lenA</code>, <code>lenB</code>, <code>dist</code> (straight line), <code>city</code> (along the grid), and sqrt, abs, exp, log, acos, min, max.</p></div>
<details><summary>How the test works</summary><p>87 kinematics answers were marked by hand. The marks “Got it” and “Nearly” are set on 32 of them. The score comes from the other 55, which hold ${t?t.n:140} key points. Your glossary counts too. A gap of 3 or 4 points can still be luck.</p>${t?`<p class="hint" style="margin-top:8px">${t.given} points were given by mistake, ${t.missed} missed and ${t.half} half right. With this embedding, “Got it” starts at ${num(t.got)} and “Nearly” at ${num(t.near)}.</p>`:''}</details>
<div class="row"><input id="rn" aria-label="Name of this embedding" placeholder="Name it" value="${r.id==='std'?'':esc(r.name)}" style="flex:1 1 180px;width:auto;max-width:300px"><button class="go" data-a="recUse" ${t?'':'disabled'}>Save and use for marking</button><button class="soft" data-a="recSave" ${t?'':'disabled'}>Save only</button></div></div></section>
<section class="sheet"><h2 style="margin-bottom:12px">Your embeddings</h2>${L.map(([id,x])=>`<div class="rec"><span><b>${esc(x.name)}</b>${use.id===id?' · used for marking':''}<br><small class="hint">${describe(x)}</small></span><b>${x.acc!=null?x.acc+'%':''}</b><div class="row">${use.id===id?'':`<button class="soft" data-a="recOn" data-k="${id}">Use for marking</button>`}<button class="soft" data-a="recOpen" data-k="${id}">Open</button>${id==='std'?'':`<button class="soft" data-a="recDel" data-k="${id}">Delete</button>`}</div></div>`).join('')}</section>
<section class="sheet"><h2>Compare two sentences</h2><div class="form"><label for="la">First sentence<input id="la" value="${esc(lb.a)}"></label><label for="lbb">Second sentence<input id="lbb" value="${esc(lb.b)}"></label><div class="row"><button class="go" data-a="cmp">Compare</button><span class="hint" id="cmpmsg" role="status"></span></div></div>
${lb.out?`<p style="margin-top:16px"><b>What the embedding sees</b></p>${lb.out.pcs.map((p,i)=>`<div class="pcs">${p.map(x=>`<i>${esc(x.replace('▁',''))||'·'}</i>`).join('')}</div><canvas class="strip" data-strip="${i}" height="34" role="img" aria-label="The numbers of sentence ${i+1}"></canvas>`).join('')}<p class="hint" style="margin-top:6px">Each stripe is one number: coral above zero, blue below. Sentences that mean the same have similar stripes.</p>
<details><summary>Show the numbers</summary><p class="mono" style="overflow-wrap:anywhere">${lb.out.v.map((v,i)=>`${i+1}: ${[...v].slice(0,24).map(num).join(', ')}…`).join('<br><br>')}</p><p class="hint" style="margin-top:8px">The first 24 of ${lb.out.v[0].length}.</p></details>
<table class="fx">${lb.out.rows.map(([n,f,x,mine])=>`<tr><td><b>${esc(n)}</b><small class="mono">${esc(f)}</small></td><td>${num(x)}${mine?`<small>${mine}</small>`:''}</td></tr>`).join('')}</table>${lb.out.clash?`<p class="warn">Your glossary says no: ${esc(lb.out.clash[0].toLowerCase())} and ${esc(lb.out.clash[1].toLowerCase())} must not be mixed up. When marking, these two are never taken for each other.</p>`:''}`:''}</section>
<section class="sheet"><h2>Meaning map</h2><p class="hint" style="margin-top:6px">Every way of saying a key point is a dot, and close meanings sit together. Crosses are common mistakes. Your sentences are stars. The map flattens many directions into two, so distances are approximate.</p>
<div class="form"><label for="mq">Question<select id="mq">${kids(null).flatMap(qsOf).map(i=>`<option value="${i}" ${i===lb.q?'selected':''}>${esc(D.questions[i].q)}</option>`).join('')}</select></label><label for="ms">Your answer <small>optional</small><textarea id="ms" rows="2">${esc(lb.say)}</textarea></label><div class="row"><button class="go" data-a="mapGo">Draw the map</button><span class="hint" id="mapmsg" role="status"></span></div></div>${lb.map?mapSvg():''}</section></div></div>`}
function mapSvg(){const M=lb.map,X=M.xy.map(p=>p[0]),Y=M.xy.map(p=>p[1]),x0=Math.min(...X),x1=Math.max(...X),y0=Math.min(...Y),y1=Math.max(...Y),W=640,H=420,P=34;
  const at=([x,y])=>[P+(x-x0)/((x1-x0)||1)*(W-2*P),P+(y-y0)/((y1-y0)||1)*(H-2*P)];
  const mark=(d,i)=>{const[x,y]=at(M.xy[i]).map(v=>+v.toFixed(1)),c=COL[d.p%COL.length],a=`data-a="tip" data-k="${i}" role="button" tabindex="0" aria-label="${esc(d.t)}"`,on=lb.tip===i?`<circle cx="${x}" cy="${y}" r="17" fill="none" stroke="#14233a" stroke-width="2"/>`:'';
    return on+(d.k==='you'?`<path ${a} transform="translate(${x} ${y})" d="M0-14 4-5 14-4 6 3 9 13 0 7-9 13-6 3-14-4-4-5z" fill="#ff8a70" stroke="#14233a" stroke-width="1.5"/>`:d.k==='no'?`<g ${a}><circle cx="${x}" cy="${y}" r="14" fill="transparent"/><path d="M${x-6} ${y-6}l12 12m0-12l-12 12" stroke="${c}" stroke-width="3.5" stroke-linecap="round"/></g>`:`<circle ${a} cx="${x}" cy="${y}" r="9" fill="${c}"/>`)};
  const d=M.L[lb.tip];return`<svg class="map" viewBox="0 0 ${W} ${H}">${M.L.map(mark).join('')}</svg><p style="min-height:52px;margin-top:10px">${d?`<b>${d.k==='you'?'You':d.k==='no'?'Mistake about point '+(d.p+1):'Point '+(d.p+1)}:</b> ${esc(d.t)}`:'Tap a dot, a cross or a star to read its sentence.'}</p><ul class="key">${M.pts.map((k,i)=>`<li><b style="background:${COL[i%COL.length]}">${i+1}</b>${esc(k)}</li>`).join('')}</ul>`}
function drawLab(){V.querySelectorAll('[data-strip]').forEach(c=>{const v=lb.out.v[c.dataset.strip],n=v.length>384?v.filter((_,i)=>lb.out.v[0][i]||lb.out.v[1][i]):v,g=c.getContext('2d');c.width=Math.max(1,n.length);let m=0;for(const x of n)m=Math.max(m,Math.abs(x));m*=.6;n.forEach((x,i)=>{const a=Math.min(1,Math.abs(x)/(m||1));g.fillStyle=x>=0?`rgba(214,72,42,${a})`:`rgba(29,70,118,${a})`;g.fillRect(i,0,1,34)})})}
async function loadBench(tell){if(Lab.ready)return;const j=await(await fetch('lab.json')).json();let b=await cache.get('lab.bin2');
  if(!b){const r=await fetch('lab.bin');if(!r.ok)throw Error('lab');const rd=r.body.getReader(),P=[];let n=0;for(;;){const{done:e,value}=await rd.read();if(e)break;P.push(value);n+=value.length;tell?.(`Fetching the test: ${(n/1e6).toFixed(1)} of 6.7 MB.`)}b=await new Blob(P).arrayBuffer();cache.set('lab.bin2',b)}
  Lab.setBench(j,b)}
const retest=()=>{lb.res=null;lb.out=null;lb.map=null;if(!Lab.ready)return;if(lb.ver!==Gloss.ver){lb.ver=Gloss.ver;lb.std=Lab.test(Lab.STD,false);lb.accs={}}for(const[k,x]of Object.entries(D.recipes))if(!lb.accs[k])try{lb.accs[k]=Lab.test(x,false).acc}catch{}
  try{const s=lb.r.id==='std';lb.res=s?lb.std:Lab.test(lb.r);lb.bare=Lab.test(lb.r,!s,false).acc}catch(e){if(typeof e!=='string')throw e}};
const keepText=()=>{const g=(s,k)=>{const e=$(s);if(e)lb[k]=e.value};g('#la','a');g('#lbb','b');g('#ms','say');g('#mq','q');const n=$('#rn');if(n)lb.r.name=n.value.trim()};
const relab=()=>{const id=document.activeElement?.id,y=scrollY;render();if(id)document.getElementById(id)?.focus({preventScroll:true});scrollTo(0,y)};
const setR=(k,x)=>{keepText();const c={layer:Number,dims:Number,unit:v=>v===true||v==='true'}[k];const was=lb.r.id;lb.r={...lb.r,[k]:c?c(x):x};if(was==='std'){lb.r.id=null;lb.r.name=''}retest();relab()};
const setPart=t=>setR(t.dataset.r,t.value);
const need=async(r,say)=>{if(r.src==='model'){const old=say;const tick=setInterval(()=>old(engMsg),300);try{await loadEngine()}finally{clearInterval(tick);old('')}}};
const saveRec=async on=>{keepText();const{id,...r}=lb.r,t=lb.res;const key=id&&id!=='std'?id:uid(),name=r.name||'Embedding '+(Object.keys(D.recipes).length+1);if(lb.accs)delete lb.accs[key];await put('recipes',key,{...r,id:key,name,got:t.got,near:t.near,acc:t.acc,at:Date.now()});lb.r={...D.recipes[key]};if(on)await put('settings','main',{...D.settings.main,recipe:key});relab();toast(on?`${name} now marks your answers.`:`${name} is saved.`)};
const labActions={
  part:b=>setR(b.dataset.k,b.dataset.x),
  bench:async()=>{keepText();const say=m=>{lb.msg=m;const e=$('#labmsg');if(e)e.textContent=m};try{await loadBench(say)}catch{return say('The test could not be fetched. Try again when you are online.')}lb.msg='';retest();if(view==='lab')relab()},
  recSave:()=>saveRec(false),recUse:()=>saveRec(true),
  recOn:async b=>{keepText();await put('settings','main',{...D.settings.main,recipe:b.dataset.k});relab();toast(active().name+' now marks your answers.')},
  recOpen:b=>{keepText();const k=b.dataset.k;lb.r=k==='std'?{...Lab.STD}:{...D.recipes[k],id:k};retest();relab();scrollTo(0,0)},
  recDel:async b=>{keepText();await trash([['recipes',b.dataset.k]],'Embedding');if(lb.r.id===b.dataset.k)lb.r={...lb.r,id:null};relab()},
  cmp:async()=>{keepText();if(!lb.a.trim()||!lb.b.trim())return toast('Write both sentences first.');const m=x=>{const e=$('#cmpmsg');if(e)e.textContent=x},r={...lb.r};try{Lab.compile(r.f)}catch(e){return toast(String(e))}
    try{await need(r,m)}catch{return m('The meaning engine could not load here.')}const v=[await Lab.vec(lb.a,r),await Lab.vec(lb.b,r)],L=lb.res||r,mine=Lab.raw(v[0],v[1],r.f);
    lb.out={clash:Gloss.clash(Gloss.find(lb.a),Gloss.find(lb.b)),v,pcs:[lb.a,lb.b].map(t=>r.src==='model'?Engine.pieces(t):r.src==='words'?t.split(/\s+/):t.replace(/\s+/g,' ').match(/.{1,3}/g)),rows:[...Lab.FORMULAS.map(([n,f])=>[n,f,Lab.raw(v[0],v[1],f),f===r.f?verdict(mine,L):'']),...(Lab.FORMULAS.some(x=>x[1]===r.f)?[]:[['Yours',r.f,mine,verdict(mine,L)]])]};if(view==='lab')relab()},
  mapGo:async()=>{keepText();const q=D.questions[lb.q];if(!q)return toast('Choose a question first.');const m=x=>{const e=$('#mapmsg');if(e)e.textContent=x},r={...lb.r};
    const L=q.pts.flatMap((p,i)=>[...lines(p)[0].map(t=>({t,p:i})),...lines(p)[1].map(t=>({t,p:i,k:'no'}))]);units(lb.say).filter(u=>!u.whole).forEach(u=>L.push({t:u.text,p:0,k:'you'}));
    try{await need(r,m)}catch{return m('The meaning engine could not load here.')}const vs=[];for(const[i,d]of L.entries()){m(`Placing sentence ${i+1} of ${L.length}.`);vs.push(await Lab.vec(d.t,r))}
    lb.tip='';lb.map={L,xy:Lab.flat(vs),pts:q.pts.map(p=>p.k)};if(view==='lab')relab()},
  tip:b=>{keepText();lb.tip=+b.dataset.k;relab()},
  seeMap:async()=>{const r=res.rows[0];lb.q=r.id;lb.say=r.text;lb.r={...active()};lb.map=null;retest();go('lab');$('#ms').scrollIntoView({block:'center'});await labActions.mapGo();$('.map')?.scrollIntoView({block:'center'})}
};


/* ---------- the glossary screen ---------- */
const chipsOf=t=>{const L=[...Gloss.find(t||'')];return L.length?`<div class="pcs">${L.map(id=>{const n=Gloss.twins(id).map(Gloss.name);return`<i>${esc(Gloss.name(id))}${n.length?` <span class="ne">≠ ${esc(n.join(', '))}</span>`:''}</i>`}).join('')}</div>`:''};
const autoList=p=>{const g=helped(p);return g.ok.length+g.no.length?`<p class="hint"><b>Written by your glossary</b><br>${g.ok.map(x=>'✓ '+esc(x)).join('<br>')}${g.no.length?'<br>'+g.no.map(x=>'✕ '+esc(x)).join('<br>'):''}</p>`:`<p class="hint">${(p.say||[]).length<3?'No glossary word found in this point yet.':'You wrote three phrases or more, so the glossary adds none.'}</p>`};
function words(){const L=Object.entries(D.terms).sort((a,b)=>a[1].name.localeCompare(b[1].name)),e=gl.edit,bare=L.filter(x=>!x[1].def).length;
  if(e)return shell(`<h2>${e.id?'Edit word':'New word'}</h2><div class="form"><label for="tn">Word<input id="tn" value="${esc(e.d.name)}"></label><label for="td">What it means <small>in your own words, one short sentence first</small><textarea id="td" rows="3">${esc(e.d.def||'')}</textarea></label>
<label for="ts">Same as <small>one per line, French or English; end with * to accept every ending, like accelerat*</small><textarea id="ts" rows="5">${esc((e.d.syn||[]).join('\n'))}</textarea></label>
<label for="tx">Never mix up with <small>one word per line; a new word is added to the glossary</small><textarea id="tx" rows="3">${esc(e.x)}</textarea></label>
<div class="row"><button class="go" data-a="wSave">Save word</button><button class="soft" data-a="wOff">Cancel</button>${e.id?`<button class="soft" data-a="wDel" data-k="${e.id}">Delete</button>`:''}</div></div>`);
  return`<div class="band"><div class="in head"><h1 style="font-size:clamp(30px,5vw,42px)">Glossary</h1><p style="max-width:62ch">Write each word once, and every question uses it. Synonyms count as the same word. Words you must not mix up can never be taken for each other, however alike the sentences look.</p></div></div>
<div class="band"><div class="in stack"><section class="sheet"><h2>Try two sentences</h2><div class="form"><div><label for="gt1">First<input id="gt1" value="${esc(gl.a)}"></label><div id="go1"></div></div><div><label for="gt2">Second<input id="gt2" value="${esc(gl.b)}"></label><div id="go2"></div></div><p id="gout" role="status"></p></div></section>
<section class="sheet"><h2>Your ${L.length} words</h2><div class="row" style="margin:14px 0"><input id="gs" value="${esc(gl.s)}" placeholder="Search a word" aria-label="Search a word" style="flex:1 1 180px;width:auto"><button class="go" data-a="wNew">Add a word</button></div>${bare?`<p class="warn" style="margin-bottom:14px">${bare} ${bare>1?'words have':'word has'} no meaning yet. Writing it yourself is already studying.</p>`:''}
${L.map(([id,t])=>{const n=Gloss.twins(id).map(Gloss.name);return`<div class="term" data-t="${esc([t.name,...(t.syn||[]),t.def].join(' ').toLowerCase())}"><div><h3>${esc(t.name)}</h3><p>${t.def?esc(t.def):'<i>No meaning yet</i>'}</p>${t.syn?.length?`<p class="hint">Same as ${esc(t.syn.join(', '))}</p>`:''}${n.length?`<p class="ne">Never mix up with ${esc(n.join(', '))}</p>`:''}</div><div class="row"><button class="soft" data-a="wEdit" data-k="${id}" aria-label="Edit ${esc(t.name)}">Edit</button><button class="soft" data-a="wDel" data-k="${id}" aria-label="Delete ${esc(t.name)}">Delete</button></div></div>`}).join('')||'<p class="hint">No words yet.</p>'}</section></div></div>`}
function sift(){const v=$('#gs')?.value.trim().toLowerCase()||'';gl.s=v;V.querySelectorAll('[data-t]').forEach(e=>e.hidden=!e.dataset.t.includes(v))}
function tryWords(){const a=$('#gt1'),b=$('#gt2');if(!a)return;gl.a=a.value;gl.b=b.value;$('#go1').innerHTML=chipsOf(gl.a)||'<p class="hint">No word from your glossary here.</p>';$('#go2').innerHTML=chipsOf(gl.b)||'<p class="hint">No word from your glossary here.</p>';
  const A=Gloss.find(gl.a),B=Gloss.find(gl.b),c=Gloss.clash(A,B),o=$('#gout');o.className=c?'warn':'hint';o.textContent=c?`Different: ${c[0].toLowerCase()} and ${c[1].toLowerCase()} must not be mixed up.`:A.size&&A.size===B.size&&[...A].every(x=>B.has(x))?'Same words, so the meaning engine decides how close they are.':'Nothing forbidden here, so the meaning engine decides how close they are.';sift()}
// saves a word; the words it must not be mixed up with are found, or created without a meaning
async function saveWord(id,d,twins){id=id||uid();await put('terms',id,{...d,not:[]});const N=[];
  for(const n of twins){let k=Gloss.byName(n);if(!k){k=uid();await put('terms',k,{name:n[0].toUpperCase()+n.slice(1),def:'',syn:[],not:[]})}if(k!==id&&!N.includes(k))N.push(k)}
  for(const[k,t]of Object.entries(D.terms))if(k!==id&&(t.not||[]).includes(id)&&!N.includes(k))await put('terms',k,{...t,not:t.not.filter(x=>x!==id)});
  await put('terms',id,{...d,not:N});return id}
// words coming from a course: a word you already have only gains synonyms
async function addWords(L){const ids=[];for(const w of L){const k=Gloss.byName(w.name);if(k){const t=D.terms[k],more=w.syn.filter(s=>!Gloss.byName(s));if(more.length||!t.def&&w.def)await put('terms',k,{...t,def:t.def||w.def,syn:[...(t.syn||[]),...more]});ids.push([k,w])}else{const id=uid();await put('terms',id,{name:w.name,def:w.def,syn:w.syn,not:[]});ids.push([id,w])}}
  for(const[id,w]of ids){const t=D.terms[id],N=[...new Set([...(t.not||[]),...w.not.map(Gloss.byName).filter(k=>k&&k!==id)])];if(N.length!==(t.not||[]).length)await put('terms',id,{...t,not:N})}}
const wordActions={
  wNew:()=>{gl.edit={id:'',d:{name:'',def:'',syn:[]},x:''};render();scrollTo(0,0);$('#tn').focus()},
  wEdit:b=>{const k=b.dataset.k;gl.edit={id:k,d:D.terms[k],x:Gloss.twins(k).map(Gloss.name).join('\n')};render();scrollTo(0,0)},wOff:()=>{gl.edit=null;render()},
  wSave:async()=>{const L=s=>$(s).value.split('\n').map(x=>x.trim()).filter(Boolean),name=$('#tn').value.trim(),e=gl.edit;if(!name)return toast('Write the word first.');const k=Gloss.byName(name);if(k&&k!==e.id)return toast(`“${D.terms[k].name}” already covers this word. Edit that one.`);
    const d={name,def:$('#td').value.trim(),syn:L('#ts')},tw=L('#tx');gl.edit=null;gl.s='';await saveWord(e.id,d,tw);render();toast('Saved. Every question uses it now.')},
  wDel:async b=>{const k=b.dataset.k;gl.edit=null;await trash([['terms',k]],'Word');render()}
};

/* ---------- actions ---------- */
const go=v=>{view=v;res=null;qr='';how=false;clearInterval(showHow.t);catEdit=null;render();scrollTo(0,0)};
const warm=()=>{if(needsModel(active()))loadEngine().catch(()=>{})};
const openQ=id=>{if(!id)return;cur=id;go('ask');warm()};
const sure=(b,t)=>{if(b.classList.contains('arm'))return true;b.classList.add('arm');b.textContent=t;setTimeout(()=>{if(b.isConnected)render()},4000);return false};
const step=(m)=>{busy=m;const s=$('#step');if(s)s.textContent=m};
const keepRun=async d=>{const r=D.run.current,a=[...r.a];a[r.i]=$('#ans').value;await put('run','current',{...r,a,i:r.i+d})};
async function gradeOne(text){const id=cur,at=Date.now();V.querySelectorAll('button').forEach(b=>b.disabled=true);
  const show=(m,rows)=>{if(view!=='ask'||cur!==id)return;if(rows&&rows[0].p[0].s!=null){res={rows,wait:m||'…'};render()}else if(m)say(m)};
  const g=await grade([{id,text,at}],show);if(!g.err)await saveRow(g.rows[0]);if(view==='ask'&&cur===id){res=g;render()}}
async function handIn(){const r=D.run.current;busy='Starting.';render();const at=Date.now();
  const g=await grade(r.q.map((id,i)=>({id,text:r.a[i]||'',at})),m=>m&&step(m));busy='';
  if(g.err){render();return toast('Marking did not work here. Your answers are kept, so try again when you are online.')}
  const pct=pc(mean(g.rows.map(x=>mean(x.p.map(p=>p.v))))),old=exs(r.ch).filter(e=>e.kind===r.kind).map(e=>e.pct),id=uid();
  res={...g,pct,prev:old.length?Math.max(...old):null,id,ch:r.ch,kind:r.kind,at};
  await put('exams',id,exDoc());for(const x of g.rows)await saveRow(x);await del('run','current');view='done';render();scrollTo(0,0)}
const exDoc=()=>({ch:res.ch,kind:res.kind,at:res.at,pct:res.pct,rows:res.rows.map(x=>({q:x.id,text:x.text.slice(0,6000),v:x.p.map(p=>p.v)}))});
async function addCat(parent){const n=$('#newch').value.trim();if(!n)return toast('Write its name first.');const id=uid();await put('chapters',id,{name:n,n:Date.now(),...(parent?{parent}:{})});ch=id;LS.set('ch',id);render()}
const A={
  link:async()=>{const m=$('#linkmsg');m.textContent='Checking the repository.';try{await BPA.connect($('#repo').value,$('#key').value);render();toast('Connected.')}catch(e){m.textContent=typeof e==='string'?e:'That did not work. Try again.'}},
  unlink:b=>{if(sure(b,'Tap again to stop')){BPA.disconnect();render()}},syncNow:()=>BPA.sync(),
  qrOn:()=>{qr='on';render();clearTimeout(A.t);A.t=setTimeout(()=>{if(qr){qr='';if(view==='sync')render()}},120000)},qrOff:()=>{qr='';render()},
  take:async()=>{const m=$('#linkmsg');m.textContent='Connecting.';try{await BPA.connect(offer.repo,offer.token);offer=null;go('home');toast('Connected. Your work is here.')}catch(e){m.textContent=typeof e==='string'?e:'That did not work. Try again.'}},leave:()=>{offer=null;go('home')},
  // one click, one install window: the browser's own event first, then its newer install command, then a short wait
  install:async()=>{const e=window.installEvent;if(e){window.installEvent=null;e.prompt();const c=await e.userChoice;if(how)showHow(false);else render();if(c?.outcome==='accepted')toast('Installing Evaluate.');return}
    if(navigator.install){try{await navigator.install();if(how)showHow(false);return toast('Evaluate is installed.')}catch(x){if(x.name==='AbortError')return;console.warn(x)}}
    showHow('onbeforeinstallprompt'in window?'wait':'steps')},howOff:()=>showHow(false),
  undo:async()=>{if(!back)return;const L=back;back=null;for(const[c,id,d]of L)await put(c,id,d);$('#toast').hidden=true;render()},
  save:()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([BPA.backup()],{type:'application/json'}));a.download='evaluate-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),9000)},
  ...labActions,...wordActions,
  go:b=>{edit=null;offer=null;gl.edit=null;go(b.dataset.k)},ch:b=>{const k=b.dataset.k;ch=k===ch&&D.chapters[k].parent?D.chapters[k].parent:k;LS.set('ch',ch);draft=null;catEdit=null;render()},
  ask:b=>openQ(b.dataset.k),next:()=>openQ(weakest(ch,view==='ask'?cur:null)||cur),again:()=>{res=null;LS.set('d-'+cur,null);render();$('#ans').focus()},
  grade:()=>{const t=$('#ans').value;t.trim()?gradeOne(t):toast('Write something first, even one line.')},giveup:()=>{const r={id:cur,text:$('#ans').value,at:Date.now(),p:D.questions[cur].pts.map(()=>({v:0,s:null}))};res={rows:[r],note:'Read the full answer, then try again in your own words'};saveRow(r);render()},
  did:async b=>{const r=res.rows[b.dataset.n],i=+b.dataset.i,q=D.questions[r.id],t=(r.p[i].said&&r.p[i].s>=.35?r.p[i].said:r.text).slice(0,300);r.p[i].v=1;r.p[i].why='';
    const pts=q.pts.map((p,j)=>j===i?{...p,say:[...(p.say||[]),t]}:p);await put('questions',r.id,{...q,pts});await saveRow(r);if(view==='done'){res.pct=pc(mean(res.rows.map(x=>mean(x.p.map(p=>p.v)))));await put('exams',res.id,exDoc())}render();toast('Counted. It will recognise that wording next time.')},
  start:async b=>{const Q=qsOf(ch),n=+b.dataset.k,q=Q.map(i=>[Math.random(),i]).sort((x,y)=>x[0]-y[0]).slice(0,n).map(x=>x[1]);await put('run','current',{ch,kind:n>5?'full':'quick',q,a:q.map(()=>''),i:0,at:Date.now()});go('exam');warm()},
  resume:()=>{go('exam');warm()},drop:async b=>{if(sure(b,'Tap again to drop')){await del('run','current');render()}},
  fwd:async()=>{const r=D.run.current,last=r.i+1>=r.q.length;await keepRun(last?0:1);last?handIn():go('exam')},back:async()=>{await keepRun(-1);go('exam')},pause:async()=>{await keepRun(0);go('home')},
  park:async()=>{const t=$('#park').value.trim();if(!t)return;$('#park').value='';await put('later',uid(),{text:t,at:Date.now(),done:false,from:view==='ask'?D.questions[cur].q:''});if(view==='later')render();toast('Parked. Keep going.')},
  dell:async b=>{await trash([['later',b.dataset.k]],'Note');render()},delx:async b=>{await trash([['exams',b.dataset.k]],'Exam');render()},delr:async()=>{await trash([['results',edit.id]],'Score');readEd();render()},
  addch:()=>addCat(null),addsub:()=>addCat(ch),catOn:()=>{catEdit=true;render();$('#cn').focus()},catOff:()=>{catEdit=null;render()},
  catSave:async()=>{const n=$('#cn').value.trim(),p=$('#cp').value;if(!n)return toast('It needs a name.');const{parent,...d}=D.chapters[ch];await put('chapters',ch,{...d,name:n,...(p?{parent:p}:{})});catEdit=null;render();toast('Saved.')},
  delch:async b=>{if(!sure(b,b.dataset.sure))return;const C=under(ch),up=D.chapters[ch].parent,Q=qsOf(ch);await trash([...C.map(i=>['chapters',i]),...Q.flatMap(i=>[['questions',i],['results',i]]),...Object.entries(D.exams).filter(([,e])=>C.includes(e.ch)).map(([i])=>['exams',i])],'Category');ch=up||null;render()},
  edit:b=>{const id=b.dataset.k;edit={id,d:structuredClone(id?D.questions[id]:{q:'',ch,m:'',pts:[{k:'',say:[],trap:[]}]})};render();scrollTo(0,0)},
  addp:()=>{readEd();edit.d.pts.push({k:'',say:[],trap:[]});render();$('#k'+(edit.d.pts.length-1)).focus()},rmp:b=>{readEd();edit.d.pts.splice(+b.dataset.i,1);render()},cancel:()=>{edit=null;render()},
  saveq:async()=>{readEd();const d=edit.d;d.pts=d.pts.filter(p=>p.k);if(!d.q||!d.pts.length){if(!d.pts.length)d.pts=[{k:'',say:[],trap:[]}];render();return toast('It needs a question and at least one key point.')}await put('questions',edit.id||uid(),{n:Date.now(),...d});edit=null;render();toast('Saved.')},
  delq:async b=>{const i=b.dataset.k;await trash([['questions',i],['results',i]],'Question');edit=null;render()},
  mk:()=>{const t=$('#paste').value;let r,w=[];try{const a=t.indexOf('{'),b=t.indexOf('['),obj=a>=0&&(b<0||a<b);r=JSON.parse(obj?t.slice(a,t.lastIndexOf('}')+1):t.slice(b,t.lastIndexOf(']')+1));if(obj){w=r.words;r=r.questions}}catch{return toast('That does not look complete. Paste Claude’s whole answer.')}
    const S=x=>String(x||''),L=x=>Array.isArray(x)?x.map(S).filter(Boolean):[];draft=(Array.isArray(r)?r:[]).filter(q=>q?.q&&Array.isArray(q.pts)).map(q=>({q:S(q.q),t:S(q.t),m:S(q.m),pts:q.pts.map(p=>({k:S(p?.k),say:L(p?.say),trap:L(p?.trap)})).filter(p=>p.k)})).filter(q=>q.pts.length);draft.words=(Array.isArray(w)?w:[]).filter(x=>x?.name).map(x=>({name:S(x.name).trim(),def:S(x.def),syn:L(x.syn),not:L(x.not)}));if(!draft.length&&!draft.words.length){draft=null;return toast('No questions were found in that text.')}render()},
  cpCourse:async()=>{if(await copy(courseAsk))toast('Copied. Paste it in Claude, then add your chapter.')},cpAns:async()=>{if(await copy(forClaude(res.rows[0])))toast('Copied. Paste it in Claude.')},
  keep:async()=>{const on=[...V.querySelectorAll('[data-d]')].filter(x=>x.checked).map(x=>+x.dataset.d),L=draft,nw=[...V.querySelectorAll('[data-w]')].filter(x=>x.checked).map(x=>draft.words[x.dataset.w]);busy='Saving';await addWords(nw);let n=Date.now();const home=ch,subs={};for(const k of kids(home))subs[D.chapters[k].name.toLowerCase()]=k;for(const i of on){const{t,...q}=L[i];let c=home;if(t){c=subs[t.toLowerCase()];if(!c){c=subs[t.toLowerCase()]=uid();await put('chapters',c,{name:t,n:n++,parent:home})}}await put('questions',uid(),{ch:c,n:n++,...q})}draft=null;busy='';render();toast(on.length+' questions'+(nw.length?' and '+nw.length+' words':'')+' added.')},toss:()=>{draft=null;render()}
};
let lock=false;
document.addEventListener('click',async e=>{const b=e.target.closest('[data-a]');if(!b||lock||b.disabled)return;const f=A[b.dataset.a];if(!f)return;lock=!['grade','mk','fwd'].includes(b.dataset.a);try{await f(b)}catch(x){console.error(x);toast('Something went wrong. Nothing you wrote was lost.')}finally{lock=false}});
document.addEventListener('input',e=>{if(e.target.id==='gt1'||e.target.id==='gt2')tryWords();if(e.target.id==='gs')sift();if(edit&&/^[ks]\d+$/.test(e.target.id)){const i=e.target.id.slice(1),k=$('#k'+i).value;$(`[data-chips="${i}"]`).innerHTML=chipsOf(k);$(`[data-auto="${i}"]`).innerHTML=autoList({k,say:$('#s'+i).value.split('\n').filter(x=>x.trim())})}if(e.target.id==='ans'&&view==='ask')LS.set('d-'+cur,e.target.value)});
document.addEventListener('change',async e=>{const t=e.target;if(t.dataset.r)return setPart(t);if(t.id==='mq'){lb.q=t.value;lb.map=null;return}if(t.id==='restore'&&t.files[0]){try{await BPA.restore(await t.files[0].text());toast('Restored.')}catch(x){toast(typeof x==='string'?x:'That did not work.')}t.value=''}if(t.id==='date'&&ch){await put('chapters',ch,{...D.chapters[ch],exam:t.value});t.blur();render()}if(t.dataset.l){await put('later',t.dataset.l,{...D.later[t.dataset.l],done:t.checked});render()}});
BPA.onstatus=s=>{const e=$('#st');if(e)e.textContent=s;const n=$('#dot');if(n)n.textContent=s};
window.onInstallReady=()=>{if(how==='wait')showHow('ready')};addEventListener('appinstalled',()=>{window.installEvent=null;if(how)showHow(false);toast('Evaluate is installed. Look for it among your apps.')});
// arriving from the QR code: read it, wipe it from the address, then ask
const arrive=()=>{const p=BPA.readPass(location.hash);if(!location.hash.startsWith('#link='))return;history.replaceState(null,'',location.pathname);if(p){offer=p;edit=null;view='sync'}else toast('That code could not be read. Scan it again.');render()};
addEventListener('hashchange',arrive);
render();arrive();connect();
if('serviceWorker'in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js',{scope:'./'}).catch(()=>{});
}
