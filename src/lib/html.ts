/** ملفات HTML المرفوعة: فك الترميز، والتحقق، وتجهيزها للعرض داخل صفحة الدرس */

/** بدون allow-same-origin: الملف يشتغل بهوية مستقلة وما يقدر يقرأ جلسة الطالب أو يتصرف باسمه */
export const HTML_SANDBOX = "allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads";

export function decodeHtml(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(b);
  const label = /<meta[^>]+charset\s*=\s*["']?\s*([\w-]+)/i.exec(new TextDecoder("latin1").decode(b.subarray(0, 4096)))?.[1] ?? "utf-8";
  try { return new TextDecoder(label).decode(b); } catch { return new TextDecoder().decode(b); }
}
export const isHtml = (s: string) => !s.includes("\0") && /<(!doctype\s+html|html|head|body|main|section|article|div|p|h[1-6]|table|style|script)[\s>]/i.test(s);

/** صفحات تعتمد على طول الشاشة أو عناصر ثابتة: تنعرض بإطار بطول الشاشة، والباقي يتمدد بطول محتواه */
export const needsFrame = (s: string) => /\d(d|s|l)?vh\b|\dvmax\b|\b(min-)?h-(dvh|svh|lvh|screen)\b|position\s*:\s*(fixed|sticky)/i.test(s.replace(/data:[\w/+.-]+;base64,[A-Za-z0-9+/=]+/g, ""));

/** ينحقن داخل الملف: بدائل مؤقتة للتخزين (ممنوع في العزل)، وإرسال الطول، ودعم الروابط الداخلية */
const bridge = (auto: boolean) => `(function(){
var w=window,d=document;
["localStorage","sessionStorage"].forEach(function(k){try{w[k].length}catch(e){var m={};var s={getItem:function(a){a=String(a);return Object.prototype.hasOwnProperty.call(m,a)?m[a]:null},setItem:function(a,v){m[String(a)]=String(v)},removeItem:function(a){delete m[String(a)]},clear:function(){m={}},key:function(i){return Object.keys(m)[i]||null}};Object.defineProperty(s,"length",{get:function(){return Object.keys(m).length}});try{Object.defineProperty(w,k,{value:s,configurable:true})}catch(x){}}});
try{d.cookie}catch(e){try{Object.defineProperty(d,"cookie",{get:function(){return""},set:function(){},configurable:true})}catch(x){}}
function send(o){o.details="html";w.parent.postMessage(o,"*")}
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
  const s = src.replace(/^\uFEFF/, ""), tag = `<script>${bridge(!needsFrame(s))}</script>`;
  const at = /<head(\s[^>]*)?>/i.exec(s) ?? /<html(\s[^>]*)?>/i.exec(s) ?? /<!doctype[^>]*>/i.exec(s);
  if (!at) return `<!doctype html>${tag}${s}`;
  const end = at.index + at[0].length;
  return s.slice(0, end) + tag + s.slice(end);
}
