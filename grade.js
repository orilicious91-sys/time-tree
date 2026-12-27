// Meaning grader. pts: [{ok:[vectors], no:[vectors]}]; units: [{text, whole, v}]
// With a glossary, T holds the terms a text uses: okT and noT for each phrase, T for the key point and for each unit.
const GOT=.6,NEAR=.5;
function units(t){const o=[];
  for(const s of t.replace(/([.!?;])\s+/g,'$1\n').split(/\n+/).map(s=>s.trim()).filter(s=>s.length>1)){
    const c=s.split(/\s*(?:,(?!\d)|:|\(|\)|(?<![\p{L}])(?:and|but|because|so|while|whereas|then|et|mais|car|donc|parce que|alors que|puis)(?![\p{L}]))\s*/iu).map(x=>x.replace(/[.!?;]+$/,'')).filter(x=>x.length>3&&(x.split(/\s+/).length>2||/[=²]/.test(x)));
    const g=o.length;if(c.length>1)c.forEach(x=>o.push({text:x,g}));o.push({text:s,g,whole:c.length>1})}
  return o.slice(0,60)}
function score(U,pts,cos){
  // words that must not be mixed up cap the closeness, however alike the sentences look
  const mx=(u,L,LT,P)=>L.reduce((m,y,i)=>{const s=cos(u.v,y);return Math.max(m,s>.3&&u.T&&(LT&&Gloss.clash(u.T,LT[i])||P&&Gloss.clash(u.T,P))?.3:s)},-1);
  for(const u of U){u.s=pts.map(p=>mx(u,p.ok,p.okT,p.T));u.t=pts.map(p=>mx(u,p.no,p.noT));u.top=Math.max(...u.s);u.trap=Math.max(...u.t);
    u.net=u.s.map((s,i)=>s-Math.max(0,u.t[i]-s+.02)*4);u.bad=u.trap>=.6&&u.trap>u.top-.02}
  return pts.map((p,i)=>{let b={s:0,text:''},w=null;
    for(const u of U){let s=u.net[i];
      if(!u.whole){if(u.bad)s=Math.min(s,.4);if(u.s[i]<u.top-.07)s=Math.min(s,s-(u.top-.07-u.s[i])*2-.02)}
      else{const k=U.filter(x=>x.g===u.g&&!x.whole);const m=Math.max(...k.map(x=>x.bad?0:x.net[i]-(x.s[i]<x.top-.07?.15:0)));if(m<.46)s=Math.min(s,.45);else s-=.04}
      if(s>b.s)b={s,text:u.text};
      if(!u.whole&&u.bad&&u.t[i]===u.trap&&(!w||u.trap>w.s))w={s:u.trap,text:u.text}}
    const v=b.s>=GOT?1:b.s>=NEAR?.5:0;let mix=null; // which two words were mixed up, to say so
    if(v<1&&p.T)for(const u of U){const c=!u.whole&&u.T&&Gloss.clash(u.T,p.T);if(c&&mx({v:u.v},p.ok)>=GOT){mix=[...c,u.text];break}}
    return{s:b.s,text:b.text,v,warn:w&&w.text,mix}})}
