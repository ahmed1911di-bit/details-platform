"use client";
import { useState } from "react";
import { joinWaitlist } from "@/integrations/waitlist";
import type { Outcome } from "@/integrations/types";
import { Modal } from "./client";
import { Bd, Ic } from "./ui";

/** مادة ما نزل محتواها: بدل الشراء يترك جواله أو بريده. النتيجة تجي من src/integrations/waitlist.ts */
export function NotifyMe({
  courseId,
  course,
  contact = "",
  cls = "btn pri",
}: {
  courseId: string;
  course: string;
  contact?: string;
  cls?: string;
}) {
  const [on, setOn] = useState(false),
    [v, setV] = useState(contact),
    [busy, setBusy] = useState(false),
    [r, setR] = useState<Outcome | null>(null),
    [bad, setBad] = useState("");
  const good = /^(\+?966|0)?5\d{8}$/.test(v.replace(/[\s-]/g, "")) || /^\S+@\S+\.\S+$/.test(v.trim());
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!good) return setBad("اكتب رقم جوال يبدأ بـ 05 أو بريد صحيح");
    setBusy(true);
    setR(null);
    setR(await joinWaitlist({ courseId, contact: v.trim() }));
    setBusy(false);
  };
  return (
    <>
      <button
        type="button"
        className={cls}
        onClick={() => {
          setR(null);
          setBad("");
          setOn(true);
        }}
      >
        <Ic n="bell" /> نبّهني إذا نزلت
      </button>
      {on && (
        <Modal title={`نبّهني إذا نزلت ${course}`} onClose={() => setOn(false)}>
          {r?.state === "done" ? (
            <div className="okbox">
              <span className="tic">
                <Ic n="check" />
              </span>
              <h3>سجّلناك</h3>
              <p className="mut">
                نرسل لك أول ما ينزل أول درس في <Bd>{course}</Bd>.
              </p>
              <button className="btn" onClick={() => setOn(false)}>
                تمام
              </button>
            </div>
          ) : (
            <form
              className="form"
              noValidate
              onSubmit={(e) => void send(e)}
              onInput={() => {
                setBad("");
                setR(null);
              }}
            >
              <p className="mut" style={{ margin: 0 }}>
                المادة تتجهز. اترك جوالك أو بريدك ونرسل لك أول ما تنزل.
              </p>
              <label>
                الجوال أو البريد
                <input
                  dir="ltr"
                  value={v}
                  onChange={(e) => setV(e.target.value)}
                  placeholder="05XXXXXXXX"
                  maxLength={200}
                  aria-invalid={!!bad}
                  autoFocus
                />
              </label>
              {bad && (
                <div className="alert bad sm" role="alert">
                  {bad}
                </div>
              )}
              <OutcomeNote r={r} />
              <button className={`btn pri big ${busy ? "busy" : ""}`}>نبّهني</button>
            </form>
          )}
        </Modal>
      )}
    </>
  );
}
/** رد نقطة الربط لما ما ينحفظ الطلب */
export const OutcomeNote = ({ r }: { r: Outcome | null }) =>
  r?.state === "failed" ? (
    <div className="alert bad sm" role="alert">
      {r.message}
    </div>
  ) : r?.state === "not-connected" ? (
    <NotSaved />
  ) : null;
/** نقولها بوضوح: هذا نموذج، وما انحفظ شيء */
export const NotSaved = () => (
  <div className="alert warn sm" role="status">
    <Ic n="note" />
    <span>
      <b>نسخة تجربة: ما انحفظ شيء.</b> هذا الجزء ينتظر الربط.
    </span>
  </div>
);
