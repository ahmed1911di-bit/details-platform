"use client";
import { useState } from "react";
import { call, copyText, Modal, useAct } from "../client";
import { Ic } from "../ui";

export function CopyLink({ url }: { url: string }) {
  return (
    <button type="button" className="btn" onClick={() => void copyText(url, "انتسخ الرابط")}>
      <Ic n="copy" /> نسخ
    </button>
  );
}
/** اسم وملاحظة للرابط، يشوفها أحمد بس */
export function GroupEdit({ g }: { g: { id: string; title: string; note: string } }) {
  const [o, setO] = useState(false),
    [v, setV] = useState(g),
    { busy, run } = useAct();
  return (
    <>
      <button
        type="button"
        className="btn"
        onClick={() => {
          setV(g);
          setO(true);
        }}
      >
        <Ic n="edit" /> تعديل
      </button>
      {o && (
        <Modal title="بيانات الرابط" onClose={() => setO(false)}>
          <form
            className="form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await run(() => call("groupEdit", { id: g.id, title: v.title, note: v.note }), "تم الحفظ"))
                setO(false);
            }}
          >
            <label>
              اسم الرابط
              <input
                value={v.title}
                onChange={(e) => setV({ ...v, title: e.target.value })}
                maxLength={80}
                dir="auto"
                placeholder="مجموعة شعبة 372"
              />
            </label>
            <label>
              ملاحظة
              <textarea
                value={v.note}
                onChange={(e) => setV({ ...v, note: e.target.value })}
                rows={3}
                maxLength={500}
              />
              <span className="xs mut">الاسم والملاحظة لك أنت، الطالب ما يشوفها.</span>
            </label>
            <div>
              <button className={`btn pri ${busy ? "busy" : ""}`}>حفظ</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
