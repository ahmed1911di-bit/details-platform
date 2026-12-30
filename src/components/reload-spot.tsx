/**
 * حدّث الصفحة وهو نازل فيها: المتصفح يعرض أولها لحظة، ثم ينط لمكانه، ثم تطلع العناصر من جديد كأنها أول مرة.
 * فنخفيها هاللحظة (المتصفح يبقي الصورة القديمة)، ونوقفها في مكانه، ونظهرها جاهزة. المكان يحفظه shell.tsx
 */
const BEFORE = `try{
var s=JSON.parse(sessionStorage.getItem("spot")||"null"),n=performance.getEntriesByType("navigation")[0];
if(s&&n&&n.type!=="navigate"&&!location.hash&&s.u===location.pathname+location.search&&s.y>8){
window.__spot=s.y;
var h=document.documentElement;
h.dataset.re="";
if(s.y>=160)delete h.dataset.top;
}}catch(e){}`;
/* ننتظر المحتوى (مو هيكل التحميل) والخط، لأن الخط يغير ارتفاع الكلام اللي فوقه. وبالكثير ثانية ونص */
const AFTER = `(function(){
var y=window.__spot,h=document.documentElement,t=performance.now(),off=false;
if(!y)return;
["touchstart","wheel","keydown","pointerdown"].forEach(function(k){addEventListener(k,function(){off=true},{passive:true,once:true})});
function past(){return performance.now()-t}
function hold(){if(off||past()>1800)return;if(Math.abs(scrollY-y)>1)scrollTo(0,y);requestAnimationFrame(hold)}
function go(){
var full=!document.querySelector(".skp")&&(document.readyState!=="loading"||h.scrollHeight-innerHeight>=y-2),
font=!document.fonts||document.fonts.status==="loaded"||past()>500;
if((full&&font)||past()>1500){
h.dataset.rd="";delete h.dataset.re;scrollTo(0,y);hold();
setTimeout(function(){delete h.dataset.rd},2500);
}else requestAnimationFrame(go)}
go()})()`;
export const Spot = ({ nonce, end }: { nonce?: string; end?: boolean }) => (
  <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: end ? AFTER : BEFORE }} />
);
