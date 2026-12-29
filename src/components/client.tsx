"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Registry } from "@/actions";
import { Ic } from "./ui";

export class CallError extends Error {
  constructor(
    message: string,
    public status: number,
    public data: Record<string, unknown>,
  ) {
    super(message);
  }
}
/** استدعاء عملية في الخادم */
export async function call<K extends keyof Registry>(
  name: K,
  input: unknown = {},
  keepalive = false,
): Promise<Awaited<ReturnType<Registry[K]>>> {
  let r: Response;
  try {
    r = await fetch(`/api/a/${name}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
      keepalive,
    });
  } catch {
    throw new CallError("ما فيه اتصال بالإنترنت. حاول مرة ثانية.", 0, {});
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new CallError(j.error ?? "صار خطأ. حاول مرة ثانية.", r.status, j);
  const op = r.headers.get("x-undo");
  if (op) window.dispatchEvent(new CustomEvent("undo-op", { detail: JSON.parse(decodeURIComponent(op)) }));
  return j;
}

export const toast = (text: string, bad = false) =>
  window.dispatchEvent(new CustomEvent("toast", { detail: { text, bad } }));
export function Toaster() {
  const [list, set] = useState<{ id: number; text: string; bad: boolean }[]>([]);
  useEffect(() => {
    let n = 0;
    const on = (e: Event) => {
      const id = ++n;
      set((l) => [...l.slice(-1), { id, ...(e as CustomEvent).detail }]);
      setTimeout(() => set((l) => l.filter((x) => x.id !== id)), 3200);
    };
    window.addEventListener("toast", on);
    return () => window.removeEventListener("toast", on);
  }, []);
  // النافذة المفتوحة تغطي كل اللي تحتها، فنرفع التنبيه لطبقة فوقها
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const b = box.current;
    if (!b?.showPopover) return;
    try {
      if (b.matches(":popover-open")) b.hidePopover();
      if (list.length) b.showPopover();
    } catch {
      /* متصفح قديم */
    }
  }, [list.length]);
  return (
    <div className="toasts" ref={box} popover="manual" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className={`toast ${t.bad ? "bad" : ""}`}>
          {t.text}
        </div>
      ))}
    </div>
  );
}

/** يشغّل عملية مع حالة انتظار ورسالة نجاح أو خطأ وتحديث الصفحة */
export function useAct() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const run = useCallback(
    async <T,>(
      fn: () => Promise<T>,
      done?: string | ((r: T) => string | void),
      refresh = true,
    ): Promise<T | undefined> => {
      setBusy(true);
      try {
        const r = await fn();
        const m = typeof done === "function" ? done(r) : done;
        if (m) toast(m);
        if (refresh) router.refresh();
        return r;
      } catch (e) {
        toast((e as Error).message, true);
        window.dispatchEvent(new Event("act-fail"));
      } finally {
        setBusy(false);
      }
    },
    [router],
  );
  return { busy, run };
}

/** كم نافذة مفتوحة الحين */
let open = 0;
export function Modal({
  title,
  wide,
  onClose,
  children,
}: {
  title: ReactNode;
  wide?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const d = ref.current!,
      from = document.activeElement as HTMLElement | null;
    if (!d.open) d.showModal();
    const cancel = (e: Event) => {
      e.preventDefault();
      close.current();
    };
    d.addEventListener("cancel", cancel);
    open++;
    document.body.style.overflow = "hidden";
    return () => {
      d.removeEventListener("cancel", cancel);
      // نافذة فوق نافذة: الصفحة تبقى ثابتة لين تنقفل كلها
      if (!--open) document.body.style.overflow = "";
      if (d.open) d.close();
      // يرجع التركيز للزر اللي فتحها، عشان اللي يستخدم لوحة المفاتيح أو قارئ الشاشة ما يضيع مكانه
      if (from?.isConnected && document.activeElement === document.body && !from.matches("input,textarea"))
        from.focus({ preventScroll: true });
    };
  }, []);
  // مكان السحب داخل النافذة، عشان تتلاشى من مكانها
  useLayoutEffect(() => {
    const b = ref.current!.querySelector<HTMLElement>(".box")!;
    return () => {
      b.dataset.y = String(b.scrollTop);
    };
  }, []);
  return (
    <dialog ref={ref} aria-label={typeof title === "string" ? title : undefined}>
      <div className="modal" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
        <div className={`box ${wide ? "wide" : ""}`}>
          <div className="row" style={{ marginBottom: 14, flexWrap: "nowrap" }}>
            <h3 style={{ margin: 0, flex: 1 }}>{title}</h3>
            <button type="button" className="btn icon" onClick={onClose} aria-label="إغلاق">
              <Ic n="x" />
            </button>
          </div>
          {children}
        </div>
      </div>
    </dialog>
  );
}
export function Confirm({
  title,
  text,
  yes,
  onYes,
  onClose,
  busy,
}: {
  title: string;
  text: ReactNode;
  yes: string;
  onYes: () => void;
  onClose: () => void;
  busy?: boolean;
}) {
  return (
    <Modal title={title} onClose={onClose}>
      <p>{text}</p>
      <div className="row">
        <button type="button" className={`btn danger ${busy ? "busy" : ""}`} onClick={onYes}>
          {yes}
        </button>
        <button type="button" className="btn" onClick={onClose}>
          إلغاء
        </button>
      </div>
    </Modal>
  );
}
export const Switch = ({ on, set, label }: { on: boolean; set: (v: boolean) => void; label: string }) => (
  <label className="sw">
    <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} aria-label={label} />
    <span />
  </label>
);

export async function copyText(text: string, msg: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast(msg);
  } catch {
    toast("تعذّر النسخ. حدّد النص وانسخه يدويًا.", true);
  }
}
