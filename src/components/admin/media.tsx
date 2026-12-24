"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { bytes, clock } from "@/lib/fmt";
import { call, Confirm, useAct } from "../client";
import { Bd, Empty, Ic, TypeIcon } from "../ui";
import { Rename } from "./forms";
import { STATUS_MEDIA, UploadBox, type AssetLite } from "./upload";

export function MediaTable({ list }: { list: (AssetLite & { error: string | null })[] }) {
  const [q, setQ] = useState(""), [f, setF] = useState(""), [del, setDel] = useState<AssetLite | null>(null), { busy, run } = useAct(), r = useRouter();
  const wait = list.filter((a) => a.status === "processing").map((a) => a.id), key = wait.join();
  useEffect(() => { if (!key) return; const t = setInterval(async () => { const s = await call("assetStatus", { ids: key.split(",").slice(0, 50) }).catch(() => []); if (s.some((x) => x.status !== "processing")) r.refresh(); }, 5000); return () => clearInterval(t); }, [key, r]);
  const l = list.filter((a) => (!q || `${a.name} ${a.uses.join(" ")}`.toLowerCase().includes(q.toLowerCase())) && (!f || (f === "unused" ? !a.uses.length : a.kind === f)));
  return (
    <><UploadBox multiple onDone={() => r.refresh()} />
      <div className="row"><div className="search" style={{ flex: "1 1 240px" }}><Ic n="search" /><input type="search" placeholder="ابحث باسم الملف أو مكان الاستخدام" value={q} onChange={(e) => setQ(e.target.value)} aria-label="بحث في المكتبة" /></div><select className="fit" value={f} onChange={(e) => setF(e.target.value)} aria-label="تصفية"><option value="">الكل</option><option value="video">فيديو</option><option value="pdf">PDF</option><option value="html">HTML</option><option value="unused">غير مستخدم</option></select></div>
      {l.length ? <div className="card" style={{ padding: 0, overflow: "hidden" }}><table className="stack"><thead><tr><th>الملف</th><th>الحالة</th><th className="num">المدة / الحجم</th><th>وين مستخدم</th><th /></tr></thead><tbody>{l.slice(0, 200).map((a) => <tr key={a.id}><td data-l="الملف"><span className="row" style={{ flexWrap: "nowrap" }}><TypeIcon t={a.kind} /><bdi className="sm" style={{ overflowWrap: "anywhere" }}>{a.name}</bdi></span></td><td data-l="الحالة"><span className={`chip ${STATUS_MEDIA[a.status][1]}`}>{STATUS_MEDIA[a.status][0]}</span>{a.error && <div className="err">{a.error}</div>}</td><td className="num" data-l="المدة / الحجم">{a.durationSec ? `${clock(a.durationSec)} · ` : ""}{bytes(a.size)}</td><td data-l="وين مستخدم" className="xs">{a.uses.map((u) => <div key={u}><Bd>{u}</Bd></div>)}{!a.uses.length && <span className="chip">غير مستخدم</span>}{a.uses.length > 1 && <span className="chip warn">مستخدم في {a.uses.length} أماكن</span>}</td><td><span className="row" style={{ flexWrap: "nowrap", gap: 6 }}><Rename name="mediaRename" id={a.id} value={a.name} field="name" title="تغيير اسم الملف" />{!a.uses.length && <button className="btn icon danger" onClick={() => setDel(a)} aria-label={`حذف ${a.name}`}><Ic n="trash" /></button>}</span></td></tr>)}</tbody></table></div> : <Empty>{list.length ? "ما فيه ملفات تطابق البحث." : "المكتبة فاضية. ارفع أول ملف من فوق."}</Empty>}
      {l.length > 200 && <p className="mut sm">نعرض أول 200 من {l.length}. استخدم البحث.</p>}
      {del && <Confirm title="حذف الملف" text={<>ينحذف <bdi>{del.name}</bdi> نهائيًا وما نقدر نرجعه.</>} yes="احذف الملف" busy={busy} onClose={() => setDel(null)} onYes={async () => { await run(() => call("mediaDelete", { id: del.id }), "انحذف الملف"); setDel(null); }} />}</>
  );
}
