// Your dictionary. Words that mean the same count as one word; words you must not mix up can never be taken for each other.
const Gloss=(()=>{
let terms=new Map,first=new Map,seen=new Map,ver=0;
const flat=t=>t.normalize('NFKC').toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/œ/g,'oe');
const cut=t=>flat(t).match(/\d+(?:[.,]\d+)?|[\p{L}\p{N}]+\*?/gu)||[];
const same=(f,w)=>f.endsWith('*')?w.startsWith(f.slice(0,-1)):w===f||w===f+'s'||w===f+'x';
// docs: [[id,{name,syn:[],not:[ids]}]]
function set(docs){ver++;terms=new Map;first=new Map;seen=new Map;
  for(const[id,d]of docs){const forms=[d.name,...(d.syn||[])].map(cut).filter(f=>f.length);terms.set(id,{id,name:d.name,def:d.def||'',raw:[d.name,...(d.syn||[])],forms:forms.map(f=>f.join(' ')),not:new Set(d.not||[])});
    for(const f of forms){const k=f[0].slice(0,1);first.has(k)||first.set(k,[]);first.get(k).push({id,f})}}
  for(const t of terms.values())for(const n of t.not)terms.get(n)?.not.add(t.id)} // a mix-up goes both ways
// the terms a sentence uses; the longest match wins, so "angular velocity" is not "velocity"
function find(text){let r=seen.get(text);if(r)return r;r=new Set;const W=cut(text);
  for(let i=0;i<W.length;){let n=0,hit=[];for(const{id,f}of first.get(W[i][0])||[]){if(f.length<n||i+f.length>W.length||!f.every((x,j)=>same(x,W[i+j])))continue;if(f.length>n){n=f.length;hit=[]}hit.push(id)}
    hit.forEach(x=>r.add(x));i+=n||1}
  if(seen.size>4000)seen.clear();seen.set(text,r);return r}
// two sentences clash when one uses a word and the other its forbidden twin
function clash(A,B){for(const a of A)if(!B.has(a))for(const b of terms.get(a)?.not||[])if(B.has(b)&&!A.has(b))return[terms.get(a).name,terms.get(b).name];return null}
// from one key point, writes other ways to say it (synonyms, meaning) and mistakes (forbidden twins)
const low=s=>s.length>1?s[0].toLowerCase()+s.slice(1):s;
function grow(k){const ok=[],no=[];for(const id of find(k)){const t=terms.get(id),plain=t.raw.filter(f=>!f.includes('*'));let re=null;
    const mine=[...plain].sort((a,b)=>b.length-a.length).find(f=>{re=new RegExp('(?<![\\p{L}\\p{N}])'+f.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?![\\p{L}\\p{N}])','iu');return re.test(k)});if(!mine)continue;
    const put=(L,w)=>L.push(k.replace(re,()=>low(w)));
    plain.filter(f=>f!==mine).slice(0,3).forEach(w=>put(ok,w));if(t.def){const w=low(t.def.split(/\.(?:\s|$)|[,:;]\s/)[0]);ok.push(k.replace(new RegExp('(?:(?<![\\p{L}])(?:the|an?|la|le|les|une?)\\s+|(?<![\\p{L}])l[’\'])?'+re.source,'iu'),()=>w))}for(const n of t.not)if(terms.has(n))put(no,terms.get(n).name)}
  return{ok:[...new Set(ok)].slice(0,8),no:[...new Set(no)].slice(0,5)}}
const byName=n=>{const f=cut(n).join(' ');if(f)for(const t of terms.values())if(t.forms.includes(f))return t.id;return null};
return{set,find,clash,grow,byName,get size(){return terms.size},get ver(){return ver},name:id=>terms.get(id)?.name,twins:id=>[...(terms.get(id)?.not||[])].filter(n=>terms.has(n))}})();
