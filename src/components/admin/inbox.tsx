"use client";
import { useState } from "react";
import { call, Confirm, useAct } from "../client";
import { Ic } from "../ui";

export function ContactActs({ id, done }: { id: string; done: boolean }) {
  const { busy, run } = useAct(),
    [del, setDel] = useState(false);
  return (
    <>
      <button
        type="button"
        className={`btn ${done ? "" : "pri"} ${busy ? "busy" : ""}`}
        onClick={() =>
          void run(() => call("contactDone", { id, done: !done }), done ? "رجعت للانتظار" : "تم الرد عليها")
        }
      >
        <Ic n={done ? "undo" : "check"} /> {done ? "رجّعها للانتظار" : "تم الرد"}
      </button>
      <button type="button" className="btn icon" aria-label="حذف الرسالة" onClick={() => setDel(true)}>
        <Ic n="trash" />
      </button>
      {del && (
        <Confirm
          title="حذف الرسالة"
          text="تنحذف نهائيًا وما ترجع."
          yes="احذفها"
          onClose={() => setDel(false)}
          onYes={() => {
            setDel(false);
            void run(() => call("contactDelete", { id }), "انحذفت الرسالة");
          }}
        />
      )}
    </>
  );
}
export function WaitRemove({ id }: { id: string }) {
  const { run } = useAct(),
    [del, setDel] = useState(false);
  return (
    <>
      <button type="button" className="btn icon" aria-label="شيله من القائمة" onClick={() => setDel(true)}>
        <Ic n="x" />
      </button>
      {del && (
        <Confirm
          title="شيله من القائمة"
          text="ما راح يوصله تنبيه لما تنزل المادة، وما نقدر نرجّعه."
          yes="شيله"
          onClose={() => setDel(false)}
          onYes={() => {
            setDel(false);
            void run(() => call("waitlistRemove", { id }), "انشال من القائمة");
          }}
        />
      )}
    </>
  );
}
