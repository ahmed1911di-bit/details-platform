"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Modal } from "./client";
import { Bd, Ic } from "./ui";

/** نفس مربعات الشعار تتناثر مرة وحدة، بدون مكتبة */
export function burst(box: HTMLElement) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  // مربع صغير؟ تتناثر بنفس العرض
  const w = Math.max(box.clientWidth, Math.min(420, innerWidth * 0.8));
  for (let k = 0; k < 34; k++) {
    const e = document.createElement("i"),
      a = -Math.PI * (0.08 + 0.84 * Math.random()),
      f = 0.35 + 0.65 * Math.random(),
      x = Math.cos(a) * w * 0.55 * f,
      y = Math.sin(a) * 130 * f;
    e.className = k % 3 ? "" : k % 2 ? "v" : "y";
    e.style.setProperty("--z", `${6 + Math.round(Math.random() * 6)}px`);
    box.append(e);
    e.animate(
      [
        { transform: "translate(0,0) scale(.2)", opacity: 1 },
        { transform: `translate(${x}px,${y}px) scale(1)`, opacity: 1, offset: 0.4, easing: "ease-in" },
        { transform: `translate(${x * 1.15}px,${y + 210}px) rotate(${x}deg) scale(.8)`, opacity: 0 },
      ],
      { duration: 1300 + 500 * Math.random(), delay: 120, easing: "cubic-bezier(.1,.8,.3,1)", fill: "both" },
    ).onfinish = () => e.remove();
  }
}
/** يقول للصفحة إن الدرس اكتمل الحين (زر تم، أو خلص الفيديو، أو سلّم الكويز) */
export const cheer = (itemId: string) =>
  window.dispatchEvent(new CustomEvent("lesson-done", { detail: itemId }));
/** العبارة حسب مكانه في الخطة: بالبداية «كفو» و«شد حيلك» بالدور، وإذا عدّى نصها «هانت»، وقبل آخر خطوة «ما بقى شيء» */
const well = (k: number, all: number) =>
  all - k === 1 && k > 1 ? "ما بقى شيء! لا توقف" : k * 2 > all ? "هانت!" : k % 2 ? "كفو عليك!" : "شد حيلك!";
/** تهنئة صغيرة تحت الشاشة لما يخلص خطوة من خطته. تبقى ظاهرة حتى لو انتقل للدرس اللي بعده */
export function praise(text: string, k: number, all: number, big = false) {
  document.querySelector(".praise")?.remove();
  const e = document.createElement("div"),
    b = document.createElement("div"),
    m = document.createElement("span"),
    t = document.createElement("div"),
    h = document.createElement("b"),
    p = document.createElement("span");
  e.className = `praise ${big ? "big" : ""}`;
  e.setAttribute("role", "status");
  b.className = "chb";
  m.innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  h.textContent = big ? "خلصت الخطة كاملة!" : well(k, all);
  p.textContent = text;
  b.append(m);
  t.append(h, p);
  e.append(b, t);
  document.body.append(e);
  burst(b);
  setTimeout(() => bye(e), big ? 5200 : 3400);
}
const bye = (e: Element) => {
  e.classList.add("bye");
  setTimeout(() => e.remove(), 320);
};
/** رجع شال العلامة: التهنئة ما لها داعي */
export const unpraise = () => document.querySelectorAll(".praise").forEach(bye);
const KEY = "cheered";
type Data = {
  title: string;
  /** باقي في التشابتر دروس ما نزلت */
  more: boolean;
  /** كم تشابتر خلص مع هذا، وكم في المادة */
  chapters: { done: number; all: number };
  bank?: string;
  next?: { href: string; title: string };
};
/** زر في لوحة التحكم يعرض التهنئة مثل ما يشوفها الطالب */
export function CheerShow(p: Data) {
  const [on, setOn] = useState(false);
  return (
    <>
      <button type="button" className="btn" onClick={() => setOn(true)}>
        <Ic n="star" /> شوف تهنئة التشابتر
      </button>
      {on && <CheerBox {...p} onClose={() => setOn(false)} />}
    </>
  );
}
/** تهنئة عند آخر درس في التشابتر: مرة وحدة لكل تشابتر */
export function Cheer({
  itemId,
  sectionId,
  last,
  ...p
}: Data & {
  itemId: string;
  sectionId: string;
  /** ما باقي في التشابتر غير هذا الدرس */
  last: boolean;
}) {
  const { more } = p,
    [on, setOn] = useState(false);
  useEffect(() => {
    if (!last) return;
    const f = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== itemId) return;
      try {
        const l = JSON.parse(localStorage.getItem(KEY) ?? "[]") as string[];
        const k = more ? `${sectionId}+` : sectionId;
        if (l.includes(k)) return;
        localStorage.setItem(KEY, JSON.stringify([...l, k].slice(-80)));
      } catch {
        /* بدون تخزين */
      }
      setTimeout(() => setOn(true), 500);
    };
    window.addEventListener("lesson-done", f);
    return () => window.removeEventListener("lesson-done", f);
  }, [last, itemId, sectionId, more]);
  return on && <CheerBox {...p} onClose={() => setOn(false)} />;
}
function CheerBox({ title, more, chapters, bank, next, onClose }: Data & { onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (box.current) burst(box.current);
  }, []);
  const { done, all } = chapters;
  return (
    <Modal title="كفو عليك!" onClose={onClose}>
      <div className="cheer">
        <div className="chb" ref={box} aria-hidden="true">
          <span>
            <Ic n="check" />
          </span>
        </div>
        <h2>
          {more ? (
            <>
              خلصت كل اللي نزل من <Bd>{title}</Bd>
            </>
          ) : (
            <>
              خلصت <Bd>{title}</Bd> كامل
            </>
          )}
        </h2>
        <p className="mut">
          {more
            ? "ثبّت اللي فهمته بكم سؤال، وأول ما ينزل الباقي تلقاه هنا."
            : done >= all
              ? "وكذا خلصت كل التشابترز. باقي تراجع وتحل اختبارات سابقة."
              : `صار معك ${done} من ${all} تشابترز. ثبّت اللي فهمته بكم سؤال قبل ما تنتقل.`}
        </p>
        {!more && (
          <div className="cpr" aria-hidden="true">
            {Array.from({ length: all }, (_, k) => (
              <i key={k} className={k < done ? "on" : ""} />
            ))}
          </div>
        )}
        <div className="bkleave">
          {bank && (
            <Link className="btn pri" href={bank}>
              <Ic n="exam" /> تدرّب على أسئلته
            </Link>
          )}
          {next && (
            <Link className={`btn ${bank ? "" : "pri"}`} href={next.href}>
              ابدأ <Bd>{next.title}</Bd>
            </Link>
          )}
          <button type="button" className="btn" onClick={onClose}>
            إغلاق
          </button>
        </div>
      </div>
    </Modal>
  );
}
