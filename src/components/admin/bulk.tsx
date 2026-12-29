"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { elements } from "@/lib/fmt";
import { call, toast, useAct } from "../client";
import { Bd, Ic } from "../ui";
const COLS = ["المادة", "القسم", "المجلد", "الترتيب", "العنوان", "اسم الملف", "الفواصل", "مجاني/مدفوع"];
export function BulkImport() {
  const [d, setD] = useState<{
      name: string;
      rows: { n: number; cells: string[]; problems: string[] }[];
    } | null>(null),
    [over, setOver] = useState(false),
    { busy, run } = useAct(),
    r = useRouter();
  const read = async (f?: File) => {
    if (!f) return;
    if (!/\.xlsx$/i.test(f.name)) return toast("ارفع ملف Excel بصيغة .xlsx", true);
    if (f.size > 10e6) return toast("حجم الملف أكبر من 10 MB", true);
    const buf = new Uint8Array(await f.arrayBuffer());
    let s = "";
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    const x = await run(() => call("bulkPreview", { b64: btoa(s) }), undefined, false);
    if (x) setD({ name: f.name, rows: x.rows });
  };
  const bad = d?.rows.filter((x) => x.problems.length).length ?? 0;
  return (
    <>
      <label
        className={`drop ${over ? "over" : ""} ${busy ? "busy" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void read(e.dataTransfer.files[0]);
        }}
      >
        <input
          type="file"
          accept=".xlsx"
          className="sr"
          onChange={(e) => {
            void read(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <Ic n="upload" />
        <b style={{ display: "block", margin: "8px 0 4px" }}>اسحب ملف Excel هنا أو اضغط للاختيار</b>
        <span className="sm mut">الأعمدة: {COLS.join("، ")}</span>
      </label>
      {d && (
        <div className="card" style={{ padding: 0, overflow: "hidden" }}>
          <div className="row" style={{ padding: 14 }}>
            <b>
              معاينة <bdi>{d.name}</bdi>
            </b>
            <span className="sp" />
            {bad ? (
              <span className="chip warn">{bad} صف يحتاج مراجعة</span>
            ) : (
              <span className="chip ok">كل الصفوف كاملة</span>
            )}
          </div>
          <div
            className="scroll"
            tabIndex={0}
            role="region"
            aria-label="معاينة الصفوف"
            style={{ maxHeight: 520, overflow: "auto" }}
          >
            <table>
              <thead>
                <tr>
                  <th>الصف</th>
                  {COLS.map((c) => (
                    <th key={c}>{c}</th>
                  ))}
                  <th>ملاحظات</th>
                </tr>
              </thead>
              <tbody>
                {d.rows.map((x) => (
                  <tr key={x.n} className={x.problems.length ? "warnrow" : ""}>
                    <td>{x.n}</td>
                    {x.cells.map((c, i) => (
                      <td key={i} className={i > 4 ? "xs" : "sm"}>
                        {c ? <Bd>{c}</Bd> : "—"}
                      </td>
                    ))}
                    <td className="err">{x.problems.join("، ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="row" style={{ padding: 14 }}>
            <span className="sm mut" style={{ flex: "1 1 200px" }}>
              كل العناصر تنضاف كمسودات. الصفوف بدون مادة أو قسم معروف ما تنستورد.
            </span>
            <button type="button" className="btn" onClick={() => setD(null)}>
              إلغاء
            </button>
            <button
              type="button"
              className={`btn pri ${busy ? "busy" : ""}`}
              onClick={async () => {
                const x = await run(
                  () => call("bulkImport", { rows: d.rows.map((y) => y.cells) }),
                  (y) =>
                    `استوردنا ${elements(y.imported)}${y.partial ? `، ${y.partial} تحتاج تكملة` : ""}${y.skipped ? `، وتخطينا ${y.skipped}` : ""}`,
                );
                if (x) {
                  setD(null);
                  r.push("/admin/content");
                }
              }}
            >
              استيراد {elements(d.rows.length)}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
