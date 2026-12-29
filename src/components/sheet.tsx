"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTrap } from "./focus";
import { Ic } from "./ui";

/** قائمة تطلع من تحت الشاشة. تنقفل بالسحب لتحت أو الضغط برا أو عند اختيار رابط */
export function Sheet({
  label,
  tone = "",
  onClose,
  children,
}: {
  label: string;
  tone?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const [out, setOut] = useState(false),
    box = useRef<HTMLDivElement>(null),
    from = useRef(0),
    end = useRef(onClose);
  end.current = onClose;
  useTrap(box);
  const close = () => {
    setOut(true);
    setTimeout(() => end.current(), 230);
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && close(),
      was = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", k);
    return () => {
      document.body.style.overflow = was;
      window.removeEventListener("keydown", k);
    };
  }, []);
  const drag = (dy: number) => {
    if (box.current) {
      box.current.style.transition = "none";
      box.current.style.transform = `translateY(${Math.max(0, dy)}px)`;
    }
  };
  const drop = (dy: number) => {
    if (!box.current) return;
    box.current.style.transition = "";
    box.current.style.transform = "";
    if (dy > 90) close();
  };
  return createPortal(
    <div className={`sheet ${tone} ${out ? "out" : ""}`}>
      <div className="bk" onClick={close} />
      <div
        className="sbx"
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onClick={(e) => (e.target as Element).closest("a") && close()}
      >
        <div
          className="shd"
          onPointerDown={(e) => {
            if ((e.target as Element).closest("button")) return;
            from.current = e.clientY;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) =>
            e.currentTarget.hasPointerCapture(e.pointerId) && drag(e.clientY - from.current)
          }
          onPointerUp={(e) =>
            e.currentTarget.hasPointerCapture(e.pointerId) && drop(e.clientY - from.current)
          }
          onPointerCancel={() => drop(0)}
        >
          <i />
          <b>{label}</b>
          <button type="button" className="btn icon" onClick={close} aria-label="إغلاق" autoFocus>
            <Ic n="x" />
          </button>
        </div>
        <div className="pn imap">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
