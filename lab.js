// The embedding workshop: how a sentence becomes numbers, how two lists are compared, and how good that is.
const Lab=(()=>{
const D=384,SLOTS=2048,POOL={mean:0,first:1,max:2};
const STD={id:'std',name:'Standard',src:'model',layer:12,pool:'mean',dims:384,unit:true,f:'dot / (lenA * lenB)',got:.6,near:.5};
const FORMULAS=[['Cosine','dot / (lenA * lenB)','Only the angle between the two arrows'],['Dot product','dot','The angle and the lengths together'],['Euclidean','1 / (1 + dist)','The straight line between the two points'],['Manhattan','1 / (1 + city)','The path along the streets of a grid'],['Angle','1 - acos(dot / (lenA * lenB)) / pi','The angle itself, not its cosine']];
/* --- formulas: a small calculator, so what you type is only ever arithmetic --- */
const FN={sqrt:Math.sqrt,abs:Math.abs,exp:Math.exp,log:Math.log,acos:x=>Math.acos(Math.max(-1,Math.min(1,x))),cos:Math.cos,min:Math.min,max:Math.max};
const VARS={dot:'dot',lena:'lenA',lenb:'lenB',dist:'dist',city:'city'};
const made=new Map;
function compile(src){if(made.has(src))return made.get(src);const T=[],re=/\s*(\d+\.?\d*|\.\d+|[A-Za-z]+|[-+*/^(),])/y,s=src.trim(),uses=new Set;
  while(re.lastIndex<s.length){const i=re.lastIndex,m=re.exec(s);if(!m)throw`“${s.slice(i).trim()[0]}” is not something a formula can use.`;T.push(m[1])}
  let i=0;const eat=x=>{if(T[i]!==x)throw T[i]?`Expected “${x}” before “${T[i]}”.`:`The formula stops too early: “${x}” is missing.`;i++};
  const sum=()=>{let a=prod();while(T[i]==='+'||T[i]==='-'){const o=T[i++],l=a,r=prod();a=o==='+'?v=>l(v)+r(v):v=>l(v)-r(v)}return a};
  const prod=()=>{let a=neg();while(T[i]==='*'||T[i]==='/'){const o=T[i++],l=a,r=neg();a=o==='*'?v=>l(v)*r(v):v=>l(v)/r(v)}return a};
  const neg=()=>{if(T[i]==='-'){i++;const a=neg();return v=>-a(v)}return pow()};
  const pow=()=>{const a=atom();if(T[i]==='^'){i++;const b=neg();return v=>a(v)**b(v)}return a};
  const atom=()=>{const t=T[i++];if(t===undefined)throw'The formula is not finished.';if(/^[\d.]/.test(t)){const n=+t;return()=>n}
    if(t==='('){const a=sum();eat(')');return a}const n=t.toLowerCase();
    if(FN[n]){eat('(');const L=[sum()];while(T[i]===','){i++;L.push(sum())}eat(')');return v=>FN[n](...L.map(f=>f(v)))}
    if(n==='pi')return()=>Math.PI;if(VARS[n]){const k=VARS[n];uses.add(k);return v=>v[k]}
    throw/^[a-z]/i.test(t)?`“${t}” is not known here. Use dot, lenA, lenB, dist, city.`:`“${t}” is in a strange place.`};
  if(!T.length)throw'Write a formula first.';const f=sum();if(i<T.length)throw`“${T[i]}” is in a strange place.`;if(!uses.size)throw'The formula must use the vectors: dot, dist or city.';
  const o={f,uses};made.set(src,o);return o}
function parts(a,b,uses){const o={dot:0,lenA:0,lenB:0,dist:0,city:0},all=!uses,n=a.length;let d=0,x=0,y=0,e=0,c=0;
  const far=all||uses.has('dist')||uses.has('city');for(let i=0;i<n;i++){const p=a[i],q=b[i];d+=p*q;x+=p*p;y+=q*q;if(far){const z=p-q;e+=z*z;c+=z<0?-z:z}}
  o.dot=d;o.lenA=Math.sqrt(x);o.lenB=Math.sqrt(y);o.dist=Math.sqrt(e);o.city=c;return o}
const raw=(a,b,f)=>{const c=compile(f),v=c.f(parts(a,b,c.uses));return Number.isFinite(v)?v:-1e6};
// puts any formula on the scale of the grader: .6 is "got it", .5 is "nearly"
const level=r=>{const k=.1/Math.max(1e-9,r.got-r.near);return x=>Math.max(-1,Math.min(2,.5+(x-r.near)*k))};
const sim=r=>{const l=level(r);return(a,b)=>l(raw(a,b,r.f))};
/* --- building the vector --- */
const plain=t=>t.normalize('NFKC').toLowerCase().normalize('NFD').replace(/\p{M}/gu,'');
const slot=w=>{let h=2166136261;for(const c of w)h=Math.imul(h^c.codePointAt(0),16777619);h^=h>>>13;return(h>>>0)%SLOTS};
function count(t,src){const v=new Float32Array(SLOTS),L=plain(t).match(/[\p{L}\p{N}²=+]+/gu)||[];
  if(src==='words')L.forEach(w=>v[slot(w)]++);else L.forEach(w=>{const z=' '+w+' ';for(let i=0;i+3<=z.length;i++)v[slot(z.slice(i,i+3))]++});return v}
const deepOf=new Map;let bench=null;
const shipped=(t,l)=>{const i=bench?.at.get(t);if(i===undefined)return null;const j=i*36+l,s=bench.S[j],o=new Float32Array(D),B=bench.V;for(let k=0;k<D;k++)o[k]=B[j*D+k]*s;return o};
const finish=(v,r)=>{if(r.src==='model'&&r.dims<D)v=v.slice(0,r.dims);if(!r.unit)return v;let s=0;for(const x of v)s+=x*x;s=Math.sqrt(s)||1;return v.map(x=>x/s)};
async function vec(t,r){if(r.src!=='model')return finish(count(t,r.src),r);const l=(r.layer-1)*3+POOL[r.pool];let v=shipped(t,l);
  if(!v){if(!deepOf.has(t)){if(deepOf.size>600)deepOf.clear();deepOf.set(t,await Engine.deep(t))}v=deepOf.get(t).slice(l*D,l*D+D)}return finish(v,r)}
const quick=(t,r)=>r.src!=='model'?finish(count(t,r.src),r):finish(shipped(t,(r.layer-1)*3+POOL[r.pool]),r);
/* --- the test: answers already marked by hand --- */
function setBench(j,buf){const n=j.texts.length*36;bench={...j,at:new Map(j.texts.map((t,i)=>[t,i])),S:new Float32Array(buf,0,n),V:new Int8Array(buf,n*4)}}
function test(r,fit=true,words=true){if(!bench)throw'The test is not loaded.';compile(r.f);const V=new Map,get=i=>{if(!V.has(i))V.set(i,quick(bench.texts[i],r));return V.get(i)};
  const all=[],T=bench.trials.map(t=>{const q=bench.pts[t.q],M=new Map;for(const u of t.u)for(const p of q)for(const y of[...p.ok,...p.no]){const x=raw(get(u.i),get(y),r.f);M.set(u.i*1e4+y,x);if(!t.new)all.push(x)}const tt=i=>words?Gloss.find(bench.texts[i]):undefined,P=words?q.map(p=>({...p,okT:p.ok.map(tt),noT:p.no.map(tt),T:tt(p.ok[0])})):q;return{...t,pts:P,M,T:t.u.map(u=>tt(u.i))}});
  const run=(fresh,got,near)=>{const l=level({got,near}),o={n:0,ok:0,given:0,missed:0,half:0};for(const t of T){if(!!t.new!==fresh)continue;const U=t.u.map((u,i)=>({text:'',g:u.g,whole:u.w,v:u.i,T:t.T[i]}));
    score(U,t.pts,(a,b)=>l(t.M.get(a*1e4+b))).forEach((x,i)=>{const e=t.e[i];if(e===.5)return;o.n++;if(x.v===e)o.ok++;else if(x.v===.5)o.half++;else if(e)o.missed++;else o.given++})}return o};
  let{got,near}=r;if(fit){all.sort((a,b)=>a-b);const at=q=>all[Math.min(all.length-1,Math.floor(q*all.length))],wide=(at(.9)-at(.1))||1e-6;const tried=[];
    for(let q=.5;q<.995;q+=.0125)for(const w of[.08,.12,.16,.2,.26,.34]){const g=at(q),m=run(false,g,g-w*wide),s=m.ok-m.given*.75-m.missed*.25;tried.push([s,g,w*wide])}
    const top=Math.max(...tried.map(x=>x[0])),good=tried.filter(x=>x[0]>=top-1.5),mid=k=>good.map(x=>x[k]).sort((a,b)=>a-b)[good.length>>1];got=mid(1);near=got-mid(2)}
  const res=run(true,got,near);return{got,near,...res,acc:Math.round(res.ok/res.n*100)}}
/* --- the map: 384 directions flattened to the two that spread the points most --- */
function flat(L){const n=L.length,d=L[0].length,c=new Float64Array(d);for(const v of L)for(let i=0;i<d;i++)c[i]+=v[i]/n;const X=L.map(v=>Float64Array.from(v,(x,i)=>x-c[i]));
  const G=X.map(a=>X.map(b=>{let s=0;for(let i=0;i<d;i++)s+=a[i]*b[i];return s})),out=[];
  for(let k=0;k<2;k++){let v=X.map((_,i)=>Math.sin(i*1.7+k+1)),e=0;for(let t=0;t<200;t++){const w=G.map(g=>g.reduce((s,x,i)=>s+x*v[i],0));e=Math.hypot(...w)||1e-12;v=w.map(x=>x/e)}out.push(v.map(x=>x*Math.sqrt(e)));for(let i=0;i<n;i++)for(let j=0;j<n;j++)G[i][j]-=e*v[i]*v[j]}
  return L.map((_,i)=>[out[0][i],out[1][i]])}
return{STD,FORMULAS,compile,parts,raw,level,sim,vec,finish,setBench,test,flat,get ready(){return!!bench}}})();
