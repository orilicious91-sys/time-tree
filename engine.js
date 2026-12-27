// The "meaning engine": turns a sentence into 384 numbers. Runs on this device.
const Engine=(()=>{
const D=384,H=12,HD=32,LN=12,I=1536;let v,names,uM,F,Q,WS,WQ,P,layers,mxl=0;
const tick=()=>new Promise(r=>{const c=new MessageChannel();c.port1.onmessage=()=>{c.port1.close();r()};c.port2.postMessage(0)});
function init(vocab,lay,wor){
  v=new Map();names=vocab.w;vocab.w.forEach((w,i)=>{v.set(w,i);if(w.length>mxl)mxl=w.length});v.s=vocab.s;uM=Math.min(...vocab.s)-10;
  F=new Float32Array(lay,0,vocab.f);Q=new Int8Array(lay,vocab.f*4);
  WS=new Float32Array(wor,0,vocab.n);WQ=new Int8Array(wor,vocab.n*4);
  let f=0,q=0;const tf=n=>F.subarray(f,f+=n),m=(o,i)=>({o,i,s:tf(o),b:tf(o),w:Q.subarray(q,q+=o*i)});
  P={pos:tf(128*D),g:tf(D),b:tf(D)};layers=[];
  for(let l=0;l<LN;l++)layers.push({q:m(D,D),k:m(D,D),v:m(D,D),a:m(D,D),i:m(I,D),o:m(D,I),n1:[tf(D),tf(D)],n2:[tf(D),tf(D)]});
}
function word(w){const n=w.length,b=new Float64Array(n+1).fill(-1e9),pr=new Int32Array(n+1),id=new Int32Array(n+1);b[0]=0;
  for(let i=0;i<n;i++)for(let j=i+1;j<=Math.min(n,i+mxl);j++){const e=v.get(w.slice(i,j));let s;
    if(e>3)s=b[i]+v.s[e];else if(j===i+1)s=b[i]+uM;else continue;if(s>b[j]){b[j]=s;pr[j]=i;id[j]=e>3?e:3}}
  const o=[];for(let j=n;j;j=pr[j])o.push(id[j]);return o.reverse()}
function tokens(t){const o=[0];for(const w of t.normalize('NFKC').split(/\s+/))if(w)o.push(...word('▁'+w));return o.slice(0,127).concat(2)}
function lin(m,x,n){const{o,i,s,b,w}=m,y=new Float32Array(n*o);
  for(let r=0;r<o;r++){const W=r*i;for(let t=0;t<n;t++){const X=t*i;let a=0,c=0,d=0,e=0;
    for(let k=0;k<i;k+=4){a+=x[X+k]*w[W+k];c+=x[X+k+1]*w[W+k+1];d+=x[X+k+2]*w[W+k+2];e+=x[X+k+3]*w[W+k+3]}
    y[t*o+r]=(a+c+d+e)*s[r]+b[r]}}return y}
function norm(x,n,g,b){for(let t=0;t<n;t++){const X=t*D;let m=0,s=0;for(let k=0;k<D;k++)m+=x[X+k];m/=D;for(let k=0;k<D;k++)s+=(x[X+k]-m)**2;s=1/Math.sqrt(s/D+1e-12);
  for(let k=0;k<D;k++)x[X+k]=(x[X+k]-m)*s*g[k]+b[k]}return x}
const erf=x=>{const s=x<0?-1:1;x=Math.abs(x);const t=1/(1+.3275911*x);return s*(1-((((1.061405429*t-1.453152027)*t+1.421413741)*t-.284496736)*t+.254829592)*t*Math.exp(-x*x))};
async function run(text,look){const T=tokens(text),n=T.length;let x=new Float32Array(n*D);
  T.forEach((id,t)=>{for(let k=0;k<D;k++)x[t*D+k]=WQ[id*D+k]*WS[id]+P.pos[t*D+k]});norm(x,n,P.g,P.b);
  for(const[l,L]of layers.entries()){const q=lin(L.q,x,n),k=lin(L.k,x,n),vv=lin(L.v,x,n),c=new Float32Array(n*D),p=new Float64Array(n);
    for(let h=0;h<H;h++){const O=h*HD;for(let t=0;t<n;t++){let mx=-1e9,sm=0;
      for(let u=0;u<n;u++){let a=0;for(let d=0;d<HD;d++)a+=q[t*D+O+d]*k[u*D+O+d];p[u]=a/Math.sqrt(HD);if(p[u]>mx)mx=p[u]}
      for(let u=0;u<n;u++)sm+=p[u]=Math.exp(p[u]-mx);
      for(let u=0;u<n;u++){const a=p[u]/sm;for(let d=0;d<HD;d++)c[t*D+O+d]+=a*vv[u*D+O+d]}}}
    const a=lin(L.a,c,n);for(let j=0;j<a.length;j++)x[j]+=a[j];norm(x,n,...L.n1);
    const g=lin(L.i,x,n);for(let j=0;j<g.length;j++)g[j]*=.5*(1+erf(g[j]*Math.SQRT1_2));
    const o=lin(L.o,g,n);for(let j=0;j<o.length;j++)x[j]+=o[j];norm(x,n,...L.n2);look?.(l,x,n);await tick()}
  return[x,n]}
// the usual embedding: last layer, average of all pieces, length 1
async function embed(text){const[x,n]=await run(text),e=new Float32Array(D);for(let t=0;t<n;t++)for(let k=0;k<D;k++)e[k]+=x[t*D+k];
  let s=0;for(const z of e)s+=z*z;s=1/Math.sqrt(s);return e.map(z=>z*s)}
// every way to read the model at once: 12 layers x (average, first piece, strongest), 384 numbers each
async function deep(text){const o=new Float32Array(LN*3*D);await run(text,(l,x,n)=>{const a=l*3*D,b=a+D,c=b+D;for(let k=0;k<D;k++){let s=0,m=-1e9;for(let t=0;t<n;t++){const z=x[t*D+k];s+=z;if(z>m)m=z}o[a+k]=s/n;o[b+k]=x[k];o[c+k]=m}});return o}
const pieces=t=>tokens(t).slice(1,-1).map(i=>i===3?'?':names[i]);
const cos=(a,b)=>{let s=0;for(let i=0;i<D;i++)s+=a[i]*b[i];return s};
return{init,embed,deep,pieces,cos,tokens}})();
