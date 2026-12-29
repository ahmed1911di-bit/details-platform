"use client";
import { useEffect, useState } from "react";
import { toast } from "./client";
import { Ic } from "./ui";

/** ملف PDF جاهز من الخادم. في الجوال تطلع نافذة الحفظ والإرسال (الملفات، واتساب، الطباعة) */
export function InvoiceFile({ id, number }: { id: string; number: number | string }) {
  const [busy, setBusy] = useState(false),
    [desk, setDesk] = useState(false);
  useEffect(() => setDesk(matchMedia("(hover: hover) and (pointer: fine)").matches), []);
  const name = `details-invoice-${number}.pdf`;
  const save = async () => {
    setBusy(true);
    try {
      const r = await fetch(`/api/invoice/${id}`);
      if (!r.ok) throw new Error(((await r.json()) as { error?: string }).error);
      const b = await r.blob(),
        f = new File([b], name, { type: "application/pdf" });
      if (!desk && navigator.canShare?.({ files: [f] }))
        try {
          return await navigator.share({ files: [f] });
        } catch (e) {
          if ((e as Error).name === "AbortError") return; // قفل النافذة بنفسه
        }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(b);
      a.download = name;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
    } catch (e) {
      toast((e as Error).message || "ما قدرنا نجهز الملف. تأكد من النت وجرب مرة ثانية", true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="row noprint">
      <button
        type="button"
        className={`btn pri ${busy ? "busy" : ""}`}
        disabled={busy}
        onClick={() => void save()}
      >
        <Ic n="dl" /> تحميل الفاتورة PDF
      </button>
      {desk && (
        <button type="button" className="btn" onClick={() => window.print()}>
          طباعة
        </button>
      )}
    </div>
  );
}
