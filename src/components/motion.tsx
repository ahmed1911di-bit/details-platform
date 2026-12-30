"use client";
import { useEffect } from "react";
import { fold } from "./folds";
import { calm, cascade, grow, rows, shown } from "./grow";

const EASE = "cubic-bezier(.3,.8,.3,1)";
/** أزرار الاختيار اللي وحد منها بس مختار: اللون ينزلق من الزر القديم للجديد */
const BARS = ".tabs,.ptabs,.fchips,.seg,.pvsw,.nav,.cvtabs,.bktabs,.bkseg",
  ON = ":scope>:is(.on,[aria-pressed=true],[aria-selected=true],[aria-checked=true])";
const NOW = new WeakMap<Element, HTMLElement>(),
  LIVE = new WeakMap<Element, { stop: () => void; pill: HTMLElement }>();
/** آخر حركة لكل شريط: لو انفتحت الصفحة الجديدة قبل ما تخلص، تكمل من مكانها */
const LAST = new Map<string, { i: number; t: number }>();
const MS = 280;
const at = (box: Element, r: DOMRect) => {
  const b = box.getBoundingClientRect();
  return {
    transform: `translate(${r.left - b.left - box.clientLeft + box.scrollLeft}px,${r.top - b.top - box.clientTop + box.scrollTop}px)`,
    width: `${r.width}px`,
    height: `${r.height}px`,
  };
};
const name = (box: Element) =>
  [...box.children]
    .filter((c) => !c.classList.contains("pill"))
    .map((c) => c.textContent)
    .join("|");

/** المحتوى الجديد يدخل بهدوء. بدون تحريك للأجزاء اللي داخلها أشرطة ثابتة */
export const enter = (l: Iterable<Element>, x = 0, y = 0, from = 0) => {
  if (calm()) return;
  for (const e of l)
    if (
      e instanceof HTMLElement &&
      !e.matches("dialog,.leave,.abar,.pvbar,.glide,script,style") &&
      !e.getAnimations().length
    )
      e.animate(
        [
          { opacity: from, ...((x || y) && { transform: `translate(${x}px,${y}px)` }) },
          { opacity: 1, ...((x || y) && { transform: "none" }) },
        ],
        { duration: 270, easing: EASE },
      );
};
/** فيه حركة شغالة داخله من السكربت، فما نعيدها */
const script = (l: Animation[]) => l.some((a) => !("animationName" in a));
const moving = (e: Element) => script(e.getAnimations({ subtree: true }));
/** كل اللي تحت شريط التبويبات داخل نفس الصفحة */
const under = (box: Element) => {
  const end = box.closest(".adm>.stackg,#main,dialog,.card") ?? document.body,
    l: Element[] = [];
  for (let n: Element | null = box; n && n !== end; n = n.parentElement)
    for (let s = n.nextElementSibling; s; s = s.nextElementSibling) l.push(s);
  return l;
};
export const shownBelow = (box: Element) => shown(under(box));
/** المحتوى الجديد تحت الشريط يطلع سطر بعد سطر. was: اللي كان ظاهر، واللي ما تغيّر منه يبقى ثابت */
export const below = (box: Element, was?: Map<Element, string | null>) => cascade(under(box), { was });
function slide(box: Element, from: DOMRect, to: HTMLElement, old: HTMLElement | null, skip = 0) {
  if (calm() || !from.width || !to.offsetWidth) return;
  const was = LIVE.get(box),
    start = was ? was.pill.getBoundingClientRect() : from;
  was?.stop();
  to.style.transition = "none";
  const s = getComputedStyle(to),
    pill = document.createElement("i");
  pill.className = "pill";
  pill.setAttribute("aria-hidden", "true");
  Object.assign(pill.style, {
    background: s.backgroundColor,
    borderRadius: s.borderRadius,
    boxShadow: s.boxShadow,
  });
  // نحفظها الحين: القراءة حية وتتغير أول ما تبدأ الحركة
  const tone = s.color;
  to.style.transition = "";
  to.classList.add("mv-to");
  old?.classList.add("mv-from");
  box.classList.add("mv");
  box.append(pill);
  const a = pill.animate([at(box, start), at(box, to.getBoundingClientRect())], {
    duration: box.matches(".ptabs") ? 380 : MS,
    easing: EASE,
    fill: "forwards",
  });
  if (skip) a.currentTime = skip;
  // لون الكلام يتغير مع وصول المستطيل: الجديد يبقى بلونه العادي لين يوصله، والقديم يرجع عادي أول ما يتركه
  const idle = [...box.children].find((c) => c !== to && c !== old && c !== pill),
    plain = getComputedStyle(idle ?? old ?? to).color,
    end = to.getBoundingClientRect(),
    far = Math.max(1, Math.hypot(end.left - start.left, end.top - start.top)),
    // متى يغطي المستطيل نص الكلمة: بنفس حركته، قريبة أو بعيدة
    mid = Math.min(0.5, (Math.abs(end.left - start.left) > 4 ? end.width : end.height) / 2 / far),
    time = { duration: Number(a.effect!.getComputedTiming().duration), easing: EASE },
    tints = [
      to.animate(
        [
          { color: plain },
          { color: plain, offset: 1 - mid * 1.25 },
          { color: tone, offset: 1 - mid * 0.75 },
          { color: tone },
        ],
        time,
      ),
      ...(old
        ? [
            old.animate(
              [
                { color: tone },
                { color: tone, offset: mid * 0.75 },
                { color: plain, offset: mid * 1.25 },
                { color: plain },
              ],
              time,
            ),
          ]
        : []),
    ];
  if (skip) for (const x of tints) x.currentTime = skip;
  const stop = () => {
    a.onfinish = null;
    a.cancel();
    tints.forEach((x) => x.cancel());
    LIVE.delete(box);
    to.style.transition = "none";
    to.classList.remove("mv-to");
    old?.classList.remove("mv-from");
    box.classList.remove("mv");
    pill.remove();
    void to.offsetWidth;
    to.style.transition = "";
  };
  a.onfinish = stop;
  LIVE.set(box, { stop, pill });
}
function check(box: Element) {
  const now = box.querySelector<HTMLElement>(ON),
    old = NOW.get(box);
  if (now === old || !now) return;
  NOW.set(box, now);
  const kids = [...box.children].filter((c) => !c.classList.contains("pill")),
    key = name(box);
  if (!old) {
    const l = LAST.get(key),
      past = l ? performance.now() - l.t : MS;
    if (l && past < MS && kids[l.i] && kids[l.i] !== now)
      slide(box, kids[l.i].getBoundingClientRect(), now, null, past);
    return;
  }
  if (!old.isConnected || old.parentElement !== box) return;
  LAST.set(key, { i: kids.indexOf(old), t: performance.now() });
  slide(box, old.getBoundingClientRect(), now, old);
  if (now.tagName !== "BUTTON") return;
  if (box.matches(".seg")) cascade(box.nextElementSibling?.children ?? [], { gap: 45, ms: 380, y: 10 });
  else if (box.matches(".tabs:not(.exs),.fchips") && !under(box).some(moving)) below(box);
}
/** عنصر ينضاف أو ينشال داخل صفحة مفتوحة: مكانه يتوسع أو ينطوي بنعومة، واللي تحته ينزل ويطلع معه */
const GROW = ".pdfbox,.alert,fieldset.svq,.card,.mdr,.uline,[data-grow]";
/** ملف كود جديد مكان القديم: ينكشف من أول سطر لآخره */
export const unroll = (e: HTMLElement) => {
  if (calm()) return;
  e.animate([{ clipPath: "inset(0 0 100% 0)" }, { clipPath: "inset(0 0 0 0)" }], {
    duration: Math.min(440, 230 + e.offsetHeight * 0.35),
    easing: "cubic-bezier(.3,.5,.3,1)",
  });
};
const SIZE = new WeakMap<HTMLElement, () => void>();
/** المحتوى تبدّل وصار أطول أو أقصر: المربع يتغير ارتفاعه بنعومة من الارتفاع القديم */
export const resize = (e: HTMLElement, from: number) => {
  SIZE.get(e)?.();
  e.style.height = "";
  const to = e.offsetHeight;
  if (calm() || !from || Math.abs(to - from) < 3) return;
  const halt = grow(e, from, to, Math.min(390, 230 + Math.abs(to - from) * 0.3), () => {
    e.style.height = "";
    SIZE.delete(e);
  });
  SIZE.set(e, halt);
};
/** عنصرين تبادلوا المحتوى: كل واحد يتحرك من مكان الثاني */
export const swap = (a: HTMLElement, b: HTMLElement) => {
  if (calm()) return;
  const d = b.offsetTop - a.offsetTop,
    o = { duration: 310, easing: EASE };
  a.animate([{ transform: `translateY(${d}px)` }, { transform: "none" }], o);
  b.animate([{ transform: `translateY(${-d}px)` }, { transform: "none" }], o);
};
/** أماكن العناصر قبل ما يغيّر الترتيب، عشان تتحرك لمكانها الجديد بدل ما تنط */
const spots = { t: 0, m: new Map<Element, number>() };
const note = (e: Event) => {
  const t = e.target as Element,
    b = e.type === "drop" ? t : t.closest?.("button");
  if (
    !b ||
    (e.type !== "drop" && !/أعلى|أسفل/.test(`${b.getAttribute("aria-label")} ${b.getAttribute("title")}`))
  )
    return;
  spots.t = performance.now();
  spots.m.clear();
  for (let n: Element | null = b; n && n.id !== "main"; n = n.parentElement)
    for (const s of n.parentElement?.children ?? []) spots.m.set(s, s.getBoundingClientRect().top + scrollY);
};
function reorder(box: Element) {
  if (calm() || performance.now() - spots.t > 8000) return;
  for (const e of box.children) {
    const was = spots.m.get(e),
      d = was === undefined ? 0 : was - (e.getBoundingClientRect().top + scrollY);
    if (Math.abs(d) > 2)
      e.animate([{ transform: `translateY(${d}px)` }, { transform: "none" }], {
        duration: 310,
        easing: EASE,
      });
  }
}
/** النوافذ والتنبيهات تطلع من الشاشة بهدوء بدل ما تختفي فجأة */
function leave(e: HTMLElement, box: Element, next: Node | null, one: boolean) {
  if (e.isConnected || calm()) return;
  const win = e.matches("dialog") ? e.querySelector<HTMLElement>(":scope>.modal") : null,
    n = win ?? e;
  const row = !win && one && e.matches(GROW);
  if (!win && !row && !e.matches(".pop,.toast,.abar")) return;
  if (!win && (!box.isConnected || box.closest(".leave"))) return;
  n.classList.add("leave");
  n.inert = true;
  n.setAttribute("aria-hidden", "true");
  if (win) document.body.append(n);
  else box.insertBefore(n, next?.parentNode === box ? next : null);
  if (row) return fold(n, false, () => n.remove());
  const inner = win?.querySelector<HTMLElement>(":scope>.box");
  if (inner) {
    inner.scrollTop = Number(inner.dataset.y) || 0;
    inner.animate([{ transform: "none" }, { transform: "translateY(14px) scale(.98)" }], {
      duration: 180,
      easing: "ease-in",
      fill: "forwards",
    });
  }
  n.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: 180,
    easing: "ease-in",
    fill: "forwards",
  }).onfinish = () => n.remove();
}
const PAGE = "#main,.adm>.stackg";
/** اللي كان على الشاشة لحظة الضغط: لو رجع نفسه في الصفحة الجديدة بنفس المكان (اسم المادة، شريط التبويبات) يبقى ثابت */
const LEFT = { t: 0, m: new Map<string, number>() };
const mark = (e: HTMLElement) =>
  `${e.tagName}|${e.className.replace(/\b(on|in|rv|still|mv)\b/g, "").trim()}|${e.textContent}`;
let BACK = 0;
const keepLeft = (e: Event) => {
  if (e.type === "click" && !(e.target as Element).closest?.("a,button")) return;
  LEFT.t = performance.now();
  BACK = e.type === "popstate" ? LEFT.t : 0;
  // القوائم اللي نرجع نفتحها له تطلع مفتوحة جاهزة، بدون ما يشوف سهمها ولونها يتغير
  if (BACK) {
    document.documentElement.dataset.calm = "";
    setTimeout(() => delete document.documentElement.dataset.calm, 700);
  }
  LEFT.m = new Map(rows(document.querySelectorAll(PAGE)).map(({ e, r }) => [mark(e), r.top]));
};
const same = ({ e, r }: { e: HTMLElement; r: DOMRect }) => {
  const y = LEFT.m.get(mark(e));
  return y !== undefined && Math.abs(y - r.top) < 6 && performance.now() - LEFT.t < 10_000;
};
/** صفحة أو جزء جديد: سطر بعد سطر. هيكل التحميل يطلع مرة وحدة، والمحتوى يجي مكانه متدرج */
const arrive = (l: Iterable<HTMLElement>, sk: boolean) => {
  // حدّث الصفحة وهو نازل: كل شيء يطلع جاهز
  if (document.documentElement.dataset.rd !== undefined) return;
  // جاي من القائمة: ننتظرها تنزاح، وبعدها تطلع الصفحة. حركتين فوق بعض تلخبط
  const wait = document.querySelector(".drawer") ? 200 : 0;
  const bones: HTMLElement[] = [],
    real: HTMLElement[] = [];
  for (const e of l) (e.matches(".sk") || e.querySelector(".sk") ? bones : real).push(e);
  // رجع لصفحة شافها قبل شوي: تطلع كلها مع بعض بهدوء، مو سطر سطر كأنها جديدة
  if (BACK && performance.now() - BACK < 4000) {
    if (!calm())
      for (const e of l) e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: "ease-out" });
    return;
  }
  enter(bones);
  cascade(real, { gap: 65, wait, skip: (x) => same(x) || script(x.e.getAnimations()) });
};
/** حركة كل التنقلات في الموقع من مكان واحد */
export function Motion() {
  useEffect(() => {
    document.querySelectorAll(BARS).forEach(check);
    // خلصت حركة أول دخول للموقع. بعدها كل شيء جديد تحركه هذي الصفحة
    const go = setTimeout(() => (document.documentElement.dataset.go = ""), 900);
    let url = location.href;
    const o = new MutationObserver((l) => {
      const bars = new Set<Element>(),
        page = new Set<HTMLElement>(),
        add = new Map<Element, HTMLElement[]>(),
        cut = new Map<Element, [HTMLElement, Node | null][]>(),
        moved = new Set<Element>();
      let sk = false; // المحتوى جاي مكان هيكل التحميل: ما نبدأ من الصفر عشان ما ترمش الشاشة
      const nav = location.href !== url,
        // تبديل داخل نفس الصفحة (فلتر، نتيجة اختبار). وهو يكتب في البحث تطلع النتائج على طول
        inner =
          nav &&
          url.split("?")[0] === location.href.split("?")[0] &&
          !document.activeElement?.matches("input");
      url = location.href;
      if (nav && !inner && document.querySelector(".drawer"))
        document.querySelector(".ptop")?.classList.add("late");
      for (const m of l) {
        if (m.type === "attributes") {
          const p = m.target.parentElement;
          if (p?.matches(BARS)) bars.add(p);
          continue;
        }
        const box = m.target as Element;
        if (box.matches?.(BARS)) bars.add(box);
        for (const n of m.addedNodes)
          if (n instanceof HTMLElement && !n.matches(".pill,.leave")) {
            if (n.matches(BARS)) bars.add(n);
            n.querySelectorAll(BARS).forEach((b) => bars.add(b));
            if (n.isConnected) add.set(box, [...(add.get(box) ?? []), n]);
          }
        for (const n of m.removedNodes)
          if (n instanceof HTMLElement && !n.matches(".pill,.leave")) {
            if (n.isConnected) moved.add(box);
            else {
              sk ||= !!n.querySelector(".sk");
              cut.set(box, [...(cut.get(box) ?? []), [n, m.nextSibling]]);
            }
          }
      }
      moved.forEach(reorder);
      add.forEach((v, box) => {
        const few =
          !nav &&
          !sk &&
          !moved.has(box) &&
          v.length < 3 &&
          !cut.has(box) &&
          document.readyState === "complete";
        if (((inner && box.closest("#main")) || (box.matches(".qhost") && cut.has(box))) && !moved.has(box))
          v.forEach((e) => page.add(e));
        else if (few)
          v.forEach((e) => {
            if (e.matches(GROW) && !e.closest(".leave") && !calm()) fold(e, true);
            else if (box.matches(PAGE)) page.add(e);
          });
        else if (box.matches?.(PAGE) && !moved.has(box)) v.forEach((e) => page.add(e));
      });
      cut.forEach((v, box) =>
        v.forEach(([e, next]) => leave(e, box, next, !nav && v.length < 3 && !add.has(box))),
      );
      // السطر اللي يتحرك من قبل (التبويبات تحرك محتواها بنفسها) ما نعيد حركته.
      // قبل الرسم مباشرة: في «رجوع» يكون مكان النزول رجع، فنحرك اللي يشوفه مو أول الصفحة
      if (page.size)
        requestAnimationFrame(() =>
          arrive(
            [...page].filter((e) => e.isConnected),
            sk,
          ),
        );
      bars.forEach((b) => b.isConnected && check(b));
    });
    const ptr = () => {
        document.documentElement.dataset.ptr = "";
      },
      keyb = (e: KeyboardEvent) => {
        if (e.key === "Tab" || e.key.startsWith("Arrow")) delete document.documentElement.dataset.ptr;
      };
    document.addEventListener("pointerdown", ptr, true);
    document.addEventListener("keydown", keyb, true);
    document.addEventListener("click", note, true);
    document.addEventListener("click", keepLeft, true);
    // «رجوع» من المتصفح: نقارن باللي قدامه الحين، مو باللي كان قبل آخر ضغطة
    window.addEventListener("popstate", keepLeft, true);
    document.addEventListener("drop", note, true);
    o.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["class", "aria-pressed", "aria-selected", "aria-checked"],
    });
    return () => {
      clearTimeout(go);
      o.disconnect();
      document.removeEventListener("pointerdown", ptr, true);
      document.removeEventListener("keydown", keyb, true);
      document.removeEventListener("click", note, true);
      document.removeEventListener("click", keepLeft, true);
      window.removeEventListener("popstate", keepLeft, true);
      document.removeEventListener("drop", note, true);
    };
  }, []);
  return null;
}
