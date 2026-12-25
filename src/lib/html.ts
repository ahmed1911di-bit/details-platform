/** ملفات HTML المرفوعة: فك الترميز، والتحقق، وتجهيزها للعرض داخل صفحة الدرس */

/** بدون allow-same-origin: الملف يشتغل بهوية مستقلة وما يقدر يقرأ جلسة الطالب أو يتصرف باسمه */
export const HTML_SANDBOX =
  "allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads";

export function decodeHtml(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(b);
  const label =
    /<meta[^>]+charset\s*=\s*["']?\s*([\w-]+)/i.exec(
      new TextDecoder("latin1").decode(b.subarray(0, 4096)),
    )?.[1] ?? "utf-8";
  try {
    return new TextDecoder(label).decode(b);
  } catch {
    return new TextDecoder().decode(b);
  }
}
export const isHtml = (s: string) =>
  !s.includes("\0") &&
  /<(!doctype\s+html|html|head|body|main|section|article|div|p|h[1-6]|table|style|script)[\s>]/i.test(s);

/** صفحات تعتمد على طول الشاشة أو عناصر ثابتة: تنعرض بإطار بطول الشاشة، والباقي يتمدد بطول محتواه */
export const needsFrame = (s: string) =>
  /\d(d|s|l)?vh\b|\dvmax\b|\b(min-)?h-(dvh|svh|lvh|screen)\b|position\s*:\s*(fixed|sticky)/i.test(
    s.replace(/data:[\w/+.-]+;base64,[A-Za-z0-9+/=]+/g, ""),
  );

/** أقصى حجم لتقدم الطالب في الصفحة الواحدة (حروف) */
export const HTML_STATE_MAX = 200_000;

/** ينحقن داخل الملف: localStorage ينحفظ في حساب الطالب عن طريق صفحة الدرس (الإطار معزول)، وإرسال الطول، ودعم الروابط الداخلية */
const bridge = (auto: boolean) => `(function(){
var w=window,d=document;
function send(o){o.details="html";w.parent.postMessage(o,"*")}
function store(m,cb){var api={getItem:function(a){a=String(a);return has(a)?m[a]:null},setItem:function(a,v){a=String(a);v=String(v);if(cb&&size()-(has(a)?m[a].length:0)+a.length+v.length>${HTML_STATE_MAX})throw new DOMException("quota","QuotaExceededError");m[a]=v;cb&&cb()},removeItem:function(a){a=String(a);if(has(a)){delete m[a];cb&&cb()}},clear:function(){Object.keys(m).forEach(function(k){delete m[k]});cb&&cb()},key:function(i){var k=Object.keys(m)[i];return k===undefined?null:k}};
function has(a){return Object.prototype.hasOwnProperty.call(m,a)}function size(){return Object.keys(m).reduce(function(n,k){return n+k.length+m[k].length},0)}
return new Proxy({},{get:function(_,k){if(k==="length")return Object.keys(m).length;if(typeof k!=="string")return undefined;return k in api?api[k]:has(k)?m[k]:undefined},set:function(_,k,v){api.setItem(k,v);return true},deleteProperty:function(_,k){api.removeItem(k);return true},has:function(_,k){return k in api||has(k)},ownKeys:function(){return Object.keys(m)},getOwnPropertyDescriptor:function(_,k){return has(k)?{value:m[k],writable:true,enumerable:true,configurable:true}:undefined}})}
var saved={};try{var n=JSON.parse(w.name);if(n&&n.details)saved=n.details}catch(e){}
var wait=false;function keep(){if(wait)return;wait=true;Promise.resolve().then(function(){wait=false;var c={};Object.keys(saved).forEach(function(k){c[k]=saved[k]});try{w.name=JSON.stringify({details:c})}catch(e){}send({store:c})})}
[["localStorage",store(saved,keep)],["sessionStorage",store({})]].forEach(function(x){try{Object.defineProperty(w,x[0],{value:x[1],configurable:true})}catch(e){}});
try{d.cookie}catch(e){try{Object.defineProperty(d,"cookie",{get:function(){return""},set:function(){},configurable:true})}catch(x){}}
d.addEventListener("keydown",function(e){if(e.key==="Escape")send({esc:1})});
if(!${auto}){return}
var last=0,step=0,same=0,off=false;
function fit(){if(off||!d.body)return;var c=getComputedStyle(d.body),h=Math.ceil(Math.max(d.documentElement.offsetHeight,d.body.scrollHeight+(parseFloat(c.marginTop)||0)+(parseFloat(c.marginBottom)||0)));if(Math.abs(h-last)<2)return;
var s=h-last;same=s>0&&s===step?same+1:0;step=s;last=h;if(same>=3){off=true;send({frame:1});return}send({h:h})}
w.addEventListener("message",function(e){if(e.source===w.parent&&e.data==="details:frame")off=true});
function to(y){if(off)return false;send({y:y});return true}
d.addEventListener("click",function(e){if(e.defaultPrevented||off)return;var a=e.target&&e.target.closest&&e.target.closest('a[href^="#"]');if(!a)return;var id=decodeURIComponent(a.getAttribute("href").slice(1)),t=id?d.getElementById(id)||d.getElementsByName(id)[0]:d.documentElement;if(!t)return;e.preventDefault();to(t.getBoundingClientRect().top)});
var si=Element.prototype.scrollIntoView;Element.prototype.scrollIntoView=function(){if(!to(this.getBoundingClientRect().top))si.apply(this,arguments)};
var st=w.scrollTo;w.scrollTo=function(a,b){var y=a&&typeof a==="object"?a.top:b;if(!to(+y||0))st.apply(w,arguments)};
function go(){fit();if(w.ResizeObserver){var r=new ResizeObserver(fit);r.observe(d.documentElement);r.observe(d.body)}new MutationObserver(function(){w.requestAnimationFrame(fit)}).observe(d.body,{childList:true,subtree:true,attributes:true,characterData:true});w.addEventListener("load",fit);if(d.fonts&&d.fonts.ready)d.fonts.ready.then(fit)}
d.readyState==="loading"?d.addEventListener("DOMContentLoaded",go):go();
})();`;

export function embedHtml(src: string): string {
  const s = src.replace(/^\uFEFF/, ""),
    tag = `<script>${bridge(!needsFrame(s))}</script>`;
  const at = /<head(\s[^>]*)?>/i.exec(s) ?? /<html(\s[^>]*)?>/i.exec(s) ?? /<!doctype[^>]*>/i.exec(s);
  if (!at) return `<!doctype html>${tag}${s}`;
  const end = at.index + at[0].length;
  return s.slice(0, end) + tag + s.slice(end);
}
