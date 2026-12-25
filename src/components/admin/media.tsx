"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { bytes, clock, count, fdateS } from "@/lib/fmt";
import { call, Confirm, Modal, useAct } from "../client";
import { Bd, Empty, Ic, TypeIcon } from "../ui";
import { Rename } from "./forms";
import { PlaceForm, UploadMany } from "./media-place";
import type { Places } from "./quiz-place";
import { STATUS_MEDIA, type AssetLite } from "./upload";

type A = AssetLite & { error: string | null; courses: string[]; courseIds: string[]; at: string };
const KINDS = [
    ["", "الكل"],
    ["video", "فيديو"],
    ["pdf", "PDF"],
    ["html", "تفاعلي"],
  ] as const,
  FREE = "غير مستخدم",
  MANY = "مستخدم في أكثر من مادة";
const files = (n: number) => count(n, "ملف واحد", "ملفان", "ملفات", "ملفًا");
/** المكتبة مفهرسة حسب المادة أو النوع، ومعها بحث وترتيب */
export function MediaTable({ list, places, lessons }: { list: A[]; places: Places; lessons: boolean }) {
  const [q, setQ] = useState(""),
    [kind, setKind] = useState(""),
    [by, setBy] = useState<"course" | "kind" | "none">("course"),
    [sort, setSort] = useState<"new" | "name" | "size">("new"),
    [del, setDel] = useState<A | null>(null),
    [up, setUp] = useState(false),
    [sel, setSel] = useState<Set<string> | null>(null),
    [put, setPut] = useState<A[] | null>(null),
    [shown, setShown] = useState(new Set<string>()),
    { busy, run } = useAct(),
    r = useRouter();
  const wait = list.filter((a) => a.status === "processing").map((a) => a.id),
    key = wait.join();
  useEffect(() => {
    if (!key) return;
    const t = setInterval(async () => {
      const s = await call("assetStatus", { ids: key.split(",").slice(0, 50) }).catch(() => []);
      if (s.some((x) => x.status !== "processing")) r.refresh();
    }, 5000);
    return () => clearInterval(t);
  }, [key, r]);
  const hit = list.filter(
      (a) => !q.trim() || `${a.name} ${a.uses.join(" ")}`.toLowerCase().includes(q.trim().toLowerCase()),
    ),
    bad = hit.filter((a) => a.status === "failed" || a.status === "uploading");
  const l = hit
    .filter((a) => (kind === "bad" ? bad.includes(a) : !kind || a.kind === kind))
    .sort((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name, "ar", { numeric: true })
        : sort === "size"
          ? b.size - a.size
          : b.at.localeCompare(a.at),
    );
  const where = (a: A) =>
    by === "none"
      ? "كل الملفات"
      : by === "kind"
        ? KINDS.find(([k]) => k === a.kind)![1]
        : !a.courses.length
          ? FREE
          : a.courses.length > 1
            ? MANY
            : a.courses[0];
  const last = (g: string) => (g === FREE ? 2 : g === MANY ? 1 : 0),
    groups = [...Map.groupBy(l, where)].sort(
      ([a], [b]) => last(a) - last(b) || a.localeCompare(b, "ar", { numeric: true }),
    );
  const row = (a: A) => (
    <div className={`mdr ${sel?.has(a.id) ? "on" : ""}`} key={a.id}>
      {sel ? (
        <input
          type="checkbox"
          checked={sel.has(a.id)}
          onChange={() => {
            const n = new Set(sel);
            if (n.has(a.id)) n.delete(a.id);
            else n.add(a.id);
            setSel(n);
          }}
          aria-label={`حدد ${a.name}`}
        />
      ) : (
        <TypeIcon t={a.kind} />
      )}
      <div className="nm">
        <bdi>{a.name}</bdi>
        <div className="xs mut">
          {a.durationSec ? `${clock(a.durationSec)} · ` : ""}
          {bytes(a.size)} · {fdateS(new Date(a.at))}
          {a.status !== "ready" && (
            <>
              {" "}
              <span className={`chip ${STATUS_MEDIA[a.status][1]}`}>{STATUS_MEDIA[a.status][0]}</span>
            </>
          )}
        </div>
        {a.error && <div className="err">{a.error}</div>}
        {!a.uses.length ? (
          <div className="xs mut">ما انضاف لدرس للحين</div>
        ) : a.uses.length === 1 ? (
          <div className="xs mut">
            <Bd>{a.uses[0]}</Bd>
          </div>
        ) : (
          a.uses.length > 1 && (
            <details>
              <summary>مستخدم في {count(a.uses.length, "مكان", "مكانين", "أماكن", "مكانًا")}</summary>
              {a.uses.map((u) => (
                <div key={u}>
                  <Bd>{u}</Bd>
                </div>
              ))}
            </details>
          )
        )}
      </div>
      {!sel && (
        <>
          <button
            className="btn icon"
            onClick={() => setPut([a])}
            aria-label={`حط ${a.name} في مادة أو درس`}
            title="حطه في مادة أو درس"
          >
            <Ic n="folder" />
          </button>
          <Rename name="mediaRename" id={a.id} value={a.name} field="name" title="تغيير اسم الملف" />
          {!a.uses.length && (
            <button className="btn icon danger" onClick={() => setDel(a)} aria-label={`حذف ${a.name}`}>
              <Ic n="trash" />
            </button>
          )}
        </>
      )}
    </div>
  );
  return (
    <>
      <div className="row">
        <div className="search" style={{ flex: "1 1 220px" }}>
          <Ic n="search" />
          <input
            type="search"
            placeholder="ابحث باسم الملف أو الدرس"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="بحث في المكتبة"
          />
        </div>
        <button className="btn pri" onClick={() => setUp(true)}>
          <Ic n="upload" /> رفع ملفات
        </button>
        {list.length > 1 && (
          <button className="btn" aria-pressed={!!sel} onClick={() => setSel(sel ? null : new Set())}>
            {sel ? "إلغاء التحديد" : "تحديد"}
          </button>
        )}
      </div>
      <div className="fchips" role="group" aria-label="نوع الملف">
        {KINDS.map(([k, t]) => (
          <button
            key={k}
            className={kind === k ? "on" : ""}
            aria-pressed={kind === k}
            onClick={() => setKind(k)}
          >
            {t} <b>{k ? hit.filter((a) => a.kind === k).length : hit.length}</b>
          </button>
        ))}
        {bad.length > 0 && (
          <button
            className={kind === "bad" ? "on" : ""}
            aria-pressed={kind === "bad"}
            onClick={() => setKind("bad")}
          >
            فيها مشكلة <b>{bad.length}</b>
          </button>
        )}
      </div>
      <div className="row sm">
        <label className="row">
          التقسيم
          <select className="fit" value={by} onChange={(e) => setBy(e.target.value as typeof by)}>
            <option value="course">حسب المادة</option>
            <option value="kind">حسب النوع</option>
            <option value="none">بدون</option>
          </select>
        </label>
        <label className="row">
          الترتيب
          <select className="fit" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
            <option value="new">الأحدث</option>
            <option value="name">الاسم</option>
            <option value="size">الأكبر حجمًا</option>
          </select>
        </label>
      </div>
      {groups.map(([g, v]) => {
        const all = shown.has(by + g),
          cut = all ? v : v.slice(0, 40);
        return (
          <details className="card mdg" key={by + g} open={groups.length === 1 || !!q.trim() || !!sel}>
            <summary>
              <b>
                <Bd>{g}</Bd>
              </b>
              <span className="chip">{files(v.length)}</span>
              <span className="sp" />
              <span className="xs mut">{bytes(v.reduce((n, a) => n + a.size, 0))}</span>
              <span className="chev">
                <Ic n="chev" />
              </span>
            </summary>
            {cut.map(row)}
            {!all && v.length > cut.length && (
              <div style={{ padding: 12 }}>
                <button className="btn" onClick={() => setShown(new Set([...shown, by + g]))}>
                  عرض الباقي ({v.length - cut.length})
                </button>
              </div>
            )}
          </details>
        );
      })}
      {!l.length && (
        <Empty>{list.length ? "ما لقينا ملفات بهذا البحث." : "ما فيه ملفات للحين. اضغط «رفع ملفات»."}</Empty>
      )}
      {sel && (
        <div className="abar" role="region" aria-label="الملفات المحددة">
          <b className="sm">{sel.size ? `${files(sel.size)} محدد` : "اختر الملفات"}</b>
          <button
            className="btn"
            onClick={() => setSel(sel.size === l.length ? new Set() : new Set(l.map((a) => a.id)))}
          >
            {sel.size === l.length ? "إلغاء الكل" : "تحديد الكل"}
          </button>
          <button
            className="btn pri"
            disabled={!sel.size}
            onClick={() => setPut(list.filter((a) => sel.has(a.id)))}
          >
            حدد مكانها
          </button>
        </div>
      )}
      {up && <UploadMany places={places} lessons={lessons} onClose={() => setUp(false)} />}
      {put && (
        <Modal
          wide
          title={put.length > 1 ? files(put.length) : <bdi>{put[0].name}</bdi>}
          onClose={() => setPut(null)}
        >
          <PlaceForm
            places={places}
            lessons={lessons}
            files={put}
            onDone={() => {
              setPut(null);
              setSel(null);
            }}
          />
        </Modal>
      )}
      {del && (
        <Confirm
          title="حذف الملف"
          text={
            <>
              ينحذف <bdi>{del.name}</bdi> نهائيًا وما نقدر نرجعه.
            </>
          }
          yes="احذف الملف"
          busy={busy}
          onClose={() => setDel(null)}
          onYes={async () => {
            await run(() => call("mediaDelete", { id: del.id }), "انحذف الملف");
            setDel(null);
          }}
        />
      )}
    </>
  );
}
