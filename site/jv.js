/* تصحيح الأكواد بـ Java: نجهز الكود هنا ونرسله للكومبايلر، ونترجم رده */
const JV=(Q=>{'use strict';
const qt=s=>String(s??'').replace(/[“”„«»]/g,'"').replace(/[‘’`]/g,"'").replace(/[–—]/g,'-').replace(/…/g,'...').replace(/\u00a0/g,' ').replace(/\r|\u0001/g,'');
const noC=s=>s.replace(/("(?:[^"\\\n]|\\.)*")|\/\/.*$|\/\*[\s\S]*?\*\//gm,(m,a)=>a||'');
const blanksOf=q=>[...q.code.matchAll(/«([\s\S]*?)»/g)].map(m=>m[1].split('||'));
const put=(code,f)=>{let k=0;return code.replace(/«[\s\S]*?»/g,()=>f(k++))};
const full=id=>{const q=Q[id];if(q.t==='fill'){const b=blanksOf(q);return put(q.code,k=>b[k][0])}const w=q.jt;return w?.into?q.code.replace(w.into[1],w.model||q.model):q.model};
/* نقسم الكود لكلاسات عشان ما يتكرر كلاس كتبه الطالب */
const tops=src=>{const s=noC(src),o=[];let d=0,st=0,q=0;for(let i=0;i<s.length;i++){const c=s[i];if(q){if(c==='\\')i++;else if(c==='"'||c==='\n')q=0;continue}if(c==='"')q=1;else if(c==='{')d++;else if(c==='}'){d--;if(!d){o.push(s.slice(st,i+1));st=i+1}}}return o};
const nameOf=s=>(s.match(/\b(?:class|interface|enum)\s+(\w+)/)||[])[1];
const IMP=/^[ \t]*import\s+[\w.*\s]+;/gm;
const merge=(stu,ctx)=>{const im=new Set(),take=s=>s.replace(IMP,m=>{im.add(m.trim());return ''}),a=take(stu),has=new Set([...noC(a).matchAll(/\b(?:class|interface|enum)\s+(\w+)/g)].map(m=>m[1]));
 const c=ctx.flatMap(s=>tops(take(s))).filter(s=>!has.has(nameOf(s)));return ([...im].join('')+a+'\n'+c.join('\n')).replace(/\bpublic\s+(?=(?:(?:abstract|final|static)\s+)*(?:class|interface|enum)\b)/g,'')};
const call=async jobs=>{if(!jobs.length)return[];const ask=async n=>{const c=new AbortController(),t=setTimeout(()=>c.abort(),25000);try{const r=await fetch(X.url,{method:'POST',body:jobs.map(j=>(j.r?'r':'c')+j.s).join('\u0001'),signal:c.signal});if(r.status===503&&n){await new Promise(z=>setTimeout(z,900+Math.random()*1500));return ask(n-1)}if(!r.ok)return null;const o=await r.json();return o.length===jobs.length?o:null}catch{return null}finally{clearTimeout(t)}};return ask(2)};
const norm=s=>String(s??'').split('\n').map(l=>l.trim().replace(/\s+/g,' ')).filter(Boolean).join('\n');
const wordy=s=>/[\u0600-\u06ff]/.test(s)||!/[;{}()=<>@.]/.test(s);

/* ===== رسائل Java بالعربي ===== */
const EM=[[/cant\.resolve/,m=>{const n=(m.match(/symbol:\s+(?:variable|class|method|constructor)\s+([\w<>]+)/)||[])[1];return n?`ما فيه شيء اسمه <bdi>${n}</bdi> في الكود. راجع الاسم.`:'فيه اسم مو معرف في الكود. راجع كتابته.'}],
[/expected/,m=>{const x=(m.match(/^(.+?) expected/)||[])[1];return x&&!/class|<identifier>/.test(x)?`ناقص <bdi>${x.replace(/'/g,'').replace(/</g,'&lt;')}</bdi>`:'فيه شيء ناقص أو زايد في الكتابة هنا.'}],
[/premature\.eof/,()=>'ناقص قوس إغلاق } في آخر الكود.'],[/not\.stmt|illegal\.start|else\.without|orphaned/,()=>'ترتيب الكتابة غلط هنا. راجع الأقواس والفواصل.'],[/unclosed\.str/,()=>'ناقص علامة " في آخر النص.'],
[/prob\.found\.req|incompatible/,()=>'النوع ما يناسب: القيمة نوعها غير النوع المطلوب.'],[/type\.found\.req/,()=>'ما يصير نوع primitive هنا. استخدم Integer أو Double.'],
[/might.*not.*init|var\.not\.init/,()=>'متغير final ما أخذ قيمة.'],[/cant\.assign.*final|cant\.assign\.val/,()=>'ما تقدر تغير قيمة متغير final.'],[/cant\.inherit\.from\.final/,()=>'الكلاس final وما ينورث منه.'],
[/does\.not\.override\.abstract/,()=>'باقي ميثود abstract ما كتبتها في الكلاس.'],[/abstract\.cant\.be\.inst/,()=>'الكلاس abstract، وما ينسوى منه أوبجكت.'],[/abstract\.meth\.cant\.have\.body/,()=>'الميثود الـ abstract ما لها بودي.'],[/missing\.meth\.body/,()=>'الميثود ناقصها بودي، أو كلمة abstract.'],[/intf\.meth\.cant|abstract\.cant\.be\.accessed/,()=>'ما تقدر تستدعي ميثود abstract بـ super.'],
[/unreported\.exception/,()=>'فيه checked exception. تحتاج throws بهيدر الميثود، أو try و catch.'],[/except\.already\.caught/,()=>'السوبر كلاس مسك الاكسبشن قبل. حط السب كلاس أول.'],[/except\.never\.thrown/,()=>'الاكسبشن هذا ما ينرمي داخل try، فما يصير له catch.'],[/try\.without/,()=>'try ناقصها catch أو finally.'],[/(catch|finally)\.without/,()=>'catch أو finally بدون try قبلها على طول.'],
[/non-static/,()=>'تستخدم شيء عادي (instance) داخل static.'],[/cant\.apply/,()=>'الباراميترات ما تناسب: راجع عددها وأنواعها.'],[/report\.access/,()=>'العضو private وما توصل له من هنا.'],[/does\.not\.override\.superclass/,()=>'@Override على ميثود مو موجودة في السوبر كلاس.'],[/override\.weaker/,()=>'الميثود لازم تكون public مثل الأصل.'],[/override\.meth/,()=>'هيدر الميثود يختلف عن السوبر كلاس.'],
[/missing\.ret/,()=>'الميثود ناقصها return.'],[/ret\.type\.req/,()=>'الميثود ناقصها نوع الإرجاع، أو اسم الكونستركتر غلط.'],[/operator\.cant/,()=>'العلامة هذي ما تشتغل على هالأنواع.'],[/already\.defined|duplicate/,()=>'الاسم مكرر.'],[/call\.must|first\.stmt|call\.to\.super/,()=>'super() وthis() لازم تكون أول سطر.'],[/intf\.expected|no\.intf\.expected/,()=>'اختلط عليك extends وimplements.']];
const ar=e=>{for(const[r,f]of EM)if(r.test(e.c||''))return f(e.m||'');return 'فيه خطأ في الكتابة هنا.'};
const er=e=>e&&{l:e.l,a:ar(e),m:(e.m||'').split('\n')[0].slice(0,160)};

/* ===== صحّح الخطأ ===== */
async function err(q,a){const J=q.err,L=q.code.split('\n'),same0=(x,y)=>noC(x).replace(/\s+/g,'')===noC(y).replace(/\s+/g,''),jobs=[],out=J.map((e,k)=>{
  const l=(a?.l||[]).find(n=>e.l.includes(n));if(l===undefined)return null;const raw=a.f?.[l];if(raw==null||same0(qt(raw),L[l-1]))return{v:false,n:1};
  const T=qt(raw),t=noC(T).trim(),z=J.length>1?L.map((x,i)=>{for(const[j,o]of J.entries())if(j!==k&&(i+1)in o.p)return o.p[i+1]===null?'':o.p[i+1];return x}):[...L],mk=x=>{const y=[...z];y[l-1]=x;return merge(y.join('\n'),[])};
  if(!t){const i=jobs.push({s:mk('')})-1;return{l,D:e.D===l,i:[i]}}
  const ok=e.ok&&new RegExp(e.ok).test(e.ok[0]==='^'?l+':'+t:t);if(ok)return{v:true};
  const w=wordy(t),i=[jobs.push({s:mk(T)})-1,...(/[;{}]\s*$/.test(t)?[]:[jobs.push({s:mk(T+';')})-1,jobs.push({s:mk(T+' {')})-1,jobs.push({s:mk(z[l-1]+'\n'+T+';')})-1]),jobs.push({s:mk(z[l-1]+'\n'+T)})-1,jobs.push({s:mk(T+'\n'+z[l-1])})-1];return{l,i,w,t,must:e.must}});
 const r=await call(jobs);if(!r)return null;
 return out.map(o=>{if(!o||'v'in o)return o;const p=o.i.map(i=>r[i]),k=p.findIndex(x=>x.ok);if('D'in o)return{v:o.D&&k===0,e:o.D||k===0?undefined:er(p[0].e[0]),del:k===0&&!o.D};
  if(o.w)return{v:null};if(k<0){const b=p.find(x=>x.e[0]&&!/expected|illegal|not\.stmt|premature|orphan|without|ret\.type/.test(x.e[0].c))||p[0];return{v:false,e:er(b.e[0])}};return{v:!o.must||new RegExp(o.must).test(o.t)?true:null}})}

/* ===== أكمل الكود ===== */
const srcFill=(q,f)=>{const[c,t]=q.jt?.ctx?[q.jt.ctx,q.jt.t]:[[],''];return merge(put(q.code,f),[...c.map(full),t||''])};
async function fill(q,a,same){const b=blanksOf(q),A=b.map((m,j)=>{const x=qt(a?.[j]||''),t=noC(x).trim(),y=m[0].trim();return !t?x:/;$/.test(y)&&!/[;{}]$/.test(t)?t+';':!/;$/.test(y)&&/;$/.test(t)?t.replace(/;+$/,''):x}),r=b.map((x,j)=>same(A[j],x)?{v:true}:A[j].trim()?{v:null}:{v:false}),bad=r.map((x,j)=>j).filter(j=>r[j].v===null);if(!bad.length)return r;
 const run=q.ro!=null,jobs=bad.map(j=>({r:run,s:srcFill(q,k=>k===j?A[j]:b[k][0])}));jobs.push({r:run,s:srcFill(q,k=>A[k].trim()?A[k]:b[k][0])});
 const o=await call(jobs);if(!o)return null;const good=x=>x.ok&&(!run||(!x.s&&norm(x.o)===norm(q.ro))),w=o[o.length-1];
 bad.forEach((j,n)=>{const x=o[n];const U=q.unc?.includes(j);if(/^(\w+)\s*=\s*\1\s*;?$/.test(noC(A[j]).trim()))r[j]={v:false,h:'كذا الباراميتر ينحفظ في نفسه، ومتغير الكلاس ما يتغير.'};else if(run&&(good(x)||good(w)))r[j]=U?{v:null,c:1}:{v:true,j:1};else if(!x.ok){const e=er(x.e[0]),m=/cant\.resolve/.test(x.e[0].c||'')&&(x.e[0].m.match(/symbol:\s+variable\s+(\w+)/)||[])[1];if(m&&!new RegExp('\\b'+m+'\\b').test(A[j]))e.a=`الاسم ما يطابق: باقي الكود يستخدم <bdi>${m}</bdi>.`;r[j]=!run&&w.ok?{v:null}:{v:false,e}}else if(!run||(x.s||'').startsWith('deny'))r[j]={v:null,c:1};else r[j]={v:false,o:x.s==='time'?'الكود يعلق وما يخلص.':(x.s||'').startsWith('ex:')?'الكود يطلع اكسبشن: <bdi>'+x.s.slice(3).replace(/^(\w+\.)+/,'').replace(/</g,'&lt;')+'</bdi>':'الكود يشتغل، بس المخرج يختلف عن المطلوب.'}});
 const id=t=>new Set(noC(t).replace(/"(?:[^"\\]|\\.)*"/g,'').match(/[A-Za-z_]\w*/g)||[]),left=bad.filter(j=>r[j].v!==true&&!r[j].h);if(left.length<2)return r;
 const own=Object.fromEntries(left.map(j=>[j,[...id(A[j])].filter(x=>!id(b[j][0]).has(x))])),G=[],seen=new Set();for(const j of left){if(seen.has(j))continue;const g=[j];seen.add(j);for(let q0=0;q0<g.length;q0++)for(const k of left)if(!seen.has(k)&&own[g[q0]].some(x=>own[k].includes(x))){seen.add(k);g.push(k)}if(g.length>1)G.push(g)}
 if(!G.length)return r;const o2=await call(G.map(g=>({r:run,s:srcFill(q,k=>g.includes(k)?A[k]:b[k][0])})));if(!o2)return r;
 const tk=t=>noC(t).match(/"(?:[^"\\]|\\.)*"|[A-Za-z_]\w*|\d[\d.]*|\S/g)||[],ren=g=>{const m={};return g.every(k=>{const x=tk(A[k]),y=tk(b[k][0]);return x.length===y.length&&x.every((t,i)=>{if(!/^[A-Za-z_]/.test(t)||!/^[A-Za-z_]/.test(y[i]))return t===y[i];return(m[t]??=y[i])===y[i]})})};
 G.forEach((g,n)=>{const x=o2[n];const y=ren(g);if(run?good(x):x.ok&&y)g.forEach(k=>r[k]=!y&&q.unc?.includes(k)?{v:null,c:1}:{v:true,j:1});else if(!run&&x.ok)g.forEach(k=>r[k]={v:null,c:1})});
 return r}

/* ===== اكتب الكود ===== */
async function write(q,a){const w=q.jt;let s=qt(a);const n0=noC(s);if(!w||!n0.trim())return null;
 const tp=w.tp&&(n0.match(new RegExp(w.tp))||[])[1]||'T',re=w.r.map(x=>new RegExp(x.replaceAll('{T}',tp)).test(n0));
 let off=0;if(w.into&&!new RegExp('class\\s+'+w.into[0]+'\\b').test(n0)){const[h,t]=q.code.split(w.into[1]);off=h.split('\n').length-1;s=h+s+t}
 else if(w.main&&!/\bclass\s+\w+/.test(n0)){s=/\bvoid\s+main\s*\(/.test(n0)?`class M__{${s}\n}`:`class M__{public static void main(String[] args){${s}\n}}`}
 const ctx=w.ctx.map(c=>c==='@code'?q.code:full(c)),jobs=[{r:!!w.main,s:merge(s,ctx)}];
 if(w.t)jobs.push({r:1,s:merge(s,[...ctx,w.x||'',`class T__{static void ok(int i,boolean b){System.out.println("\\n#"+i+"="+b);}public static void main(String[] a__){${w.t}}}`])});
 const o=await call(jobs);if(!o)return null;const[c,t]=o,R={ok:c.ok,r:[...re]};if(!c.ok){R.e=c.e.slice(0,3).map(x=>{const y=er(x);y.l-=off;return y});return R}
 if(w.main){R.o=c.o;R.s=c.s;const bad=c.s&&!c.s.startsWith('deny');if((c.s||'').startsWith('deny'))R.r=re;else for(const[i,x]of Object.entries(w.out||{}))R.r[i]=re[i]&&!bad&&new RegExp(x).test(c.o||'')}
 if(t){if(!t.ok)R.sig=er(t.e[0]);else if((t.s||'').startsWith('deny'));else{const v={};for(const m of (t.o||'').matchAll(/#(\d+)=(\w+)/g))v[m[1]]=m[2]==='true';for(const m of w.t.matchAll(/ok\((\d+),/g)){const i=+m[1];R.r[i]=v[i]===true;if(!R.r[i])(R.t??=[]).push(i)}if(t.s)R.x=t.s}}
 return R}
const X={url:'api/java',err,fill,write,ar,noC,blanksOf,srcFill,full,merge,call,norm,qt};return X});
if(typeof module!=='undefined')module.exports=JV;
