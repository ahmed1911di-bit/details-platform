"use client";
import { usePathname, useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { call, Confirm, toast } from "../client";
import { navStart } from "../nav";
import { PreviewReturn } from "../preview";
import { Bd, Ic } from "../ui";

type Op = { id: string; label: string } | null;
/** قيم النموذج كنص واحد، عشان نعرف إذا رجع مثل ما كان */
const state = (f: HTMLFormElement) =>
  [...f.elements]
    .map((e) =>
      e instanceof HTMLInputElement && (e.type === "checkbox" || e.type === "radio")
        ? +e.checked
        : ((e as HTMLInputElement).value ?? ""),
    )
    .join("\u0001");
/** شريط يطلع وقت الحاجة بس: إذا عندك تعديل ما انحفظ، أو بعد عملية سويتها الحين وتقدر تتراجع عنها */
export function AdminBody({ pv, children }: { pv: boolean; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null),
    dirty = useRef(new Set<HTMLFormElement>()),
    // شكل كل نموذج قبل ما يلمسه، واللي تغير بزر مو بحقل
    was = useRef(new WeakMap<HTMLFormElement, string>()),
    byBtn = useRef(new WeakSet<HTMLFormElement>()),
    sent = useRef<HTMLFormElement[]>([]),
    r = useRouter(),
    path = usePathname();
  const [n, setN] = useState(0),
    [key, setKey] = useState(0),
    [leave, setLeave] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    [wait, go] = useTransition();
  // آخر عملية سواها الحين: تتراجع عنها، أو تعيدها إذا تراجعت. تختفي لحالها بعد 12 ثانية أو إذا طلع من الصفحة
  const [op, setOp] = useState<{ way: "undo" | "redo"; id: string; label: string } | null>(null);
  useEffect(() => {
    const on = (e: Event) => setOp({ way: "undo", ...(e as CustomEvent<NonNullable<Op>>).detail });
    window.addEventListener("undo-op", on);
    return () => window.removeEventListener("undo-op", on);
  }, []);
  // رجع للوحة بزر المتصفح وهو لسا في معاينة الطالب: نطلعه منها لحاله
  useEffect(() => {
    if (pv)
      void call("preview", { mode: "off" })
        .then(() => r.refresh())
        .catch(() => {});
  }, [pv, r]);
  const live = () => {
    for (const f of dirty.current)
      if (!f.isConnected || (!byBtn.current.has(f) && was.current.get(f) === state(f)))
        dirty.current.delete(f);
    return dirty.current;
  };
  const count = () => setN(live().size);
  useEffect(() => {
    dirty.current.clear();
    setN(0);
  }, [path]);
  useEffect(() => {
    const el = box.current!;
    const formOf = (t: EventTarget | null) => {
      const f = (t as Element | null)?.closest?.("form");
      return f && !f.closest("dialog") ? f : null;
    };
    const touch = (e: Event) => {
      const f = formOf(e.target);
      if (f && !dirty.current.has(f)) was.current.set(f, state(f));
    };
    const change = (e: Event) => {
      const f = formOf(e.target);
      if (f) {
        dirty.current.add(f);
        count();
      }
    };
    const click = (e: Event) => {
      if (!(e.target as Element).closest("[data-dirty]")) return;
      const f = formOf(e.target);
      if (f) byBtn.current.add(f);
      change(e);
    };
    // انحذف النموذج نفسه من الصفحة (زي حذف سؤال طالب): ما عاد فيه شي ينحفظ
    const gone = new MutationObserver(() => dirty.current.size && count());
    gone.observe(el, { childList: true, subtree: true });
    const submit = (e: Event) => {
      const f = formOf(e.target);
      if (f) {
        dirty.current.delete(f);
        byBtn.current.delete(f);
        sent.current = [...sent.current.slice(-4), f];
        count();
      }
    };
    // العملية ما نجحت: التعديل باقي بدون حفظ
    const fail = () => {
      const f = sent.current.pop();
      if (f?.isConnected) {
        byBtn.current.add(f);
        dirty.current.add(f);
      }
      count();
    };
    const drafted = () => {
      dirty.current.clear();
      count();
    };
    const out = (e: BeforeUnloadEvent) => {
      if (live().size) e.preventDefault();
    };
    const link = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.("a");
      if (!a || !live().size || a.target || e.metaKey || e.ctrlKey || a.origin !== location.origin) return;
      e.preventDefault();
      e.stopPropagation();
      window.dispatchEvent(new Event("menu-close"));
      setLeave(a.pathname + a.search);
    };
    el.addEventListener("focusin", touch);
    el.addEventListener("pointerdown", touch, true);
    el.addEventListener("input", change);
    el.addEventListener("change", change);
    el.addEventListener("click", click);
    el.addEventListener("submit", submit, true);
    window.addEventListener("act-fail", fail);
    window.addEventListener("drafted", drafted);
    window.addEventListener("beforeunload", out);
    document.addEventListener("click", link, true);
    return () => {
      gone.disconnect();
      el.removeEventListener("focusin", touch);
      el.removeEventListener("pointerdown", touch, true);
      el.removeEventListener("input", change);
      el.removeEventListener("change", change);
      el.removeEventListener("click", click);
      el.removeEventListener("submit", submit, true);
      window.removeEventListener("act-fail", fail);
      window.removeEventListener("drafted", drafted);
      window.removeEventListener("beforeunload", out);
      document.removeEventListener("click", link, true);
    };
  }, []);
  const save = () => {
    const l = [...live()].filter((f) => !f.dataset.new);
    if (!l.length) return toast("هذا نموذج إضافة. اضغط الزر اللي داخله عشان ينضاف.", true);
    l.forEach((f) => f.requestSubmit());
  };
  const reset = () => {
    dirty.current.clear();
    setN(0);
    setKey((k) => k + 1);
  };
  const step = async () => {
    if (!op) return;
    const { way } = op;
    setBusy(true);
    try {
      await call(way, { id: op.id });
      const up = /^(\/admin\/(content|quizzes))\/[0-9a-f-]{36}/.exec(path);
      if (way === "undo" && up && /^أضاف (عنصر|اختبارًا قصير)/.test(op.label)) {
        toast("تم التراجع");
        return r.push(up[1]);
      }
      setOp({ ...op, way: way === "undo" ? "redo" : "undo" });
      go(() => {
        r.refresh();
        setKey((k) => k + 1);
      });
    } catch (e) {
      toast((e as Error).message, true);
      setOp(null);
      r.refresh();
    } finally {
      setBusy(false);
    }
  };
  // مع «تقليل الحركة» ما فيه خط ينقص، فالوقت لحاله
  useEffect(() => {
    if (!op || !matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setTimeout(() => setOp(null), 12000);
    return () => clearTimeout(t);
  }, [op]);
  // انتقل لصفحة ثانية: ما عاد لها علاقة
  const at = useRef(path);
  useEffect(() => {
    if (at.current === path) return;
    at.current = path;
    setOp(null);
  }, [path]);
  const cls = busy || wait ? "busy" : "";
  return (
    <>
      <PreviewReturn />
      <div ref={box} className="stackg" style={{ paddingBottom: 40 }}>
        <Fragment key={key}>{children}</Fragment>
      </div>
      {n > 0 ? (
        <div className="abar" role="region" aria-label="تعديلات ما انحفظت">
          <b className="sm" aria-live="polite">
            عندك تعديلات ما انحفظت
          </b>
          <button
            type="button"
            className="btn"
            onClick={() => {
              reset();
              toast("رجعت البيانات مثل آخر حفظ");
            }}
          >
            إلغاء التعديل
          </button>
          <button type="button" className={`btn pri ${cls}`} onClick={save}>
            حفظ
          </button>
        </div>
      ) : (
        op && (
          <div className="abar tmp" role="region" aria-label="التراجع" key={op.way + op.id}>
            <span className="sm" aria-live="polite">
              {op.way === "redo" ? "تراجعنا عن: " : "تم: "}
              <Bd>{op.label}</Bd>
            </span>
            <button type="button" className={`btn ${cls}`} onClick={() => void step()}>
              <Ic n="undo" c={op.way === "redo" ? "flip" : undefined} />{" "}
              {op.way === "redo" ? "إعادة" : "تراجع"}
            </button>
            <button type="button" className="btn icon" onClick={() => setOp(null)} aria-label="إخفاء">
              <Ic n="x" />
            </button>
            {/* الخط ينقص مع الوقت، ويوقف إذا حط يده على الشريط */}
            <i className={`left ${cls ? "hold" : ""}`} onAnimationEnd={() => setOp(null)} aria-hidden />
          </div>
        )
      )}
      {leave && (
        <Confirm
          title="تعديلات ما انحفظت"
          text="إذا طلعت الحين تروح تعديلاتك على هذه الصفحة."
          yes="اطلع بدون حفظ"
          onClose={() => setLeave(null)}
          onYes={() => {
            dirty.current.clear();
            setN(0);
            const to = leave;
            setLeave(null);
            navStart();
            r.push(to);
          }}
        />
      )}
    </>
  );
}
