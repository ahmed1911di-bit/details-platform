"use client";
import { usePathname, useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { call, Confirm, toast } from "../client";
import { navStart } from "../nav";
import { PreviewReturn } from "../preview";
import { Bd, Ic } from "../ui";

type Op = { id: string; label: string } | null;
/** شريط يطلع وقت الحاجة بس: إذا عندك تعديل ما انحفظ، أو بعد عملية تقدر تتراجع عنها أو تعيدها */
export function AdminBody({
  ops,
  pv,
  children,
}: {
  pv: boolean;
  ops: { undo: Op; redo: Op };
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null),
    dirty = useRef(new Set<HTMLFormElement>()),
    sent = useRef<HTMLFormElement[]>([]),
    r = useRouter(),
    path = usePathname();
  const [n, setN] = useState(0),
    [key, setKey] = useState(0),
    [leave, setLeave] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    [wait, go] = useTransition();
  const sig = `${ops.undo?.id ?? ""}/${ops.redo?.id ?? ""}`,
    seen = useRef(sig),
    [show, setShow] = useState(false),
    hold = useRef(false);
  // عملية جديدة: يطلع الشريط ثواني ثم يختفي لحاله
  useEffect(() => {
    if (seen.current === sig) return;
    seen.current = sig;
    setShow(true);
  }, [sig]);
  useEffect(() => {
    if (!show || busy || wait) return;
    const t = setInterval(() => {
      if (!hold.current) setShow(false);
    }, 9000);
    return () => clearInterval(t);
  }, [show, sig, busy, wait]);
  useEffect(() => {
    setShow(false);
  }, [path]);
  // رجع للوحة بزر المتصفح وهو لسا في معاينة الطالب: نطلعه منها لحاله
  useEffect(() => {
    if (pv)
      void call("preview", { mode: "off" })
        .then(() => r.refresh())
        .catch(() => {});
  }, [pv, r]);
  const live = () => {
    for (const f of dirty.current) if (!f.isConnected) dirty.current.delete(f);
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
    const change = (e: Event) => {
      const f = formOf(e.target);
      if (f) {
        dirty.current.add(f);
        count();
      }
    };
    const click = (e: Event) => {
      if ((e.target as Element).closest("[data-dirty]")) change(e);
    };
    const submit = (e: Event) => {
      const f = formOf(e.target);
      if (f) {
        dirty.current.delete(f);
        sent.current = [...sent.current.slice(-4), f];
        count();
      }
    };
    // العملية ما نجحت: التعديل باقي بدون حفظ
    const fail = () => {
      const f = sent.current.pop();
      if (f?.isConnected) dirty.current.add(f);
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
    el.addEventListener("input", change);
    el.addEventListener("change", change);
    el.addEventListener("click", click);
    el.addEventListener("submit", submit, true);
    window.addEventListener("act-fail", fail);
    window.addEventListener("beforeunload", out);
    document.addEventListener("click", link, true);
    return () => {
      el.removeEventListener("input", change);
      el.removeEventListener("change", change);
      el.removeEventListener("click", click);
      el.removeEventListener("submit", submit, true);
      window.removeEventListener("act-fail", fail);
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
  const step = async (way: "undo" | "redo") => {
    if (way === "undo" && n) {
      reset();
      return toast("رجعت البيانات مثل آخر حفظ");
    }
    const op = ops[way];
    if (!op) return;
    setBusy(true);
    try {
      await call(way, { id: op.id });
      toast(way === "undo" ? `تراجعنا عن: ${op.label}` : `أعدنا: ${op.label}`);
      const up = /^(\/admin\/(content|quizzes))\/[0-9a-f-]{36}/.exec(path);
      if (way === "undo" && up && /^أضاف (عنصر|اختبارًا قصير)/.test(op.label)) return r.push(up[1]);
      go(() => {
        r.refresh();
        setKey((k) => k + 1);
      });
    } catch (e) {
      toast((e as Error).message, true);
      r.refresh();
    } finally {
      setBusy(false);
    }
  };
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
          <button type="button" className="btn" onClick={() => void step("undo")}>
            إلغاء التعديل
          </button>
          <button type="button" className={`btn pri ${cls}`} onClick={save}>
            حفظ
          </button>
        </div>
      ) : (
        show &&
        (ops.undo || ops.redo) && (
          <div
            className="abar tmp"
            role="region"
            aria-label="التراجع والإعادة"
            onPointerEnter={() => {
              hold.current = true;
            }}
            onPointerLeave={() => {
              hold.current = false;
            }}
          >
            <span className="sm" aria-live="polite">
              {ops.redo ? (
                <>
                  تراجعت عن: <Bd>{ops.redo.label}</Bd>
                </>
              ) : (
                <>
                  انحفظ: <Bd>{ops.undo!.label}</Bd>
                </>
              )}
            </span>
            {ops.undo && (
              <button
                type="button"
                className={`btn ${cls}`}
                title={ops.undo.label}
                onClick={() => void step("undo")}
              >
                <Ic n="undo" /> تراجع
              </button>
            )}
            {ops.redo && (
              <button
                type="button"
                className={`btn ${cls}`}
                title={ops.redo.label}
                onClick={() => void step("redo")}
              >
                <Ic n="undo" c="flip" /> إعادة
              </button>
            )}
            <button type="button" className="btn icon" onClick={() => setShow(false)} aria-label="إخفاء">
              <Ic n="x" />
            </button>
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
