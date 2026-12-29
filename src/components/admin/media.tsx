"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { bytes, clock, count, fdateS } from "@/lib/fmt";
import { flatFolders, folderPath } from "@/lib/folders";
import { call, Confirm, Modal, useAct } from "../client";
import { HTML_SANDBOX } from "@/lib/html";
import { PdfView } from "../pdf";
import { Player } from "../player";
import { Bd, Empty, Ic, TypeIcon } from "../ui";
import { Rename } from "./forms";
import { PlaceForm, UploadMany } from "./media-place";
import type { Places } from "./quiz-place";
import { STATUS_MEDIA, type AssetLite } from "./upload";

type A = AssetLite & {
  error: string | null;
  courses: string[];
  courseIds: string[];
  at: string;
  folderId: string | null;
  /** له درس، فنعرف نرتبه لحاله */
  placed: boolean;
};
type Fold = { id: string; name: string; parentId: string | null };
const KINDS = [
    ["", "الكل"],
    ["video", "فيديو"],
    ["pdf", "PDF"],
    ["html", "تفاعلي"],
  ] as const,
  FREE = "غير مستخدم",
  MANY = "مستخدم في أكثر من مادة";
const files = (n: number) => count(n, "ملف واحد", "ملفان", "ملفات", "ملفًا");
/** يفتح الملف داخل النافذة: يشغّل المقطع، ويعرض الـ PDF والصفحة التفاعلية */
function Preview({ a }: { a: A }) {
  const [url, setUrl] = useState(""),
    [err, setErr] = useState("");
  useEffect(() => {
    if (a.kind !== "html") return;
    call("mediaOpen", { id: a.id })
      .then((x) => setUrl(x.url))
      .catch((e: Error) => setErr(e.message));
  }, [a]);
  if (a.kind === "video")
    return <Player source={{ assetId: a.id }} title={a.name} duration={a.durationSec} />;
  if (a.kind === "pdf") return <PdfView itemId="" mediaId={a.id} title={a.name} />;
  if (err) return <div className="alert bad">{err}</div>;
  return url ? (
    <iframe className="mpv" src={url} title={a.name} sandbox={HTML_SANDBOX} referrerPolicy="no-referrer" />
  ) : (
    <div className="sk" style={{ height: 320 }} role="status" aria-label="جاري فتح الملف" />
  );
}
/** يختار مجلد من المجلدات، أو يسوي جديد */
function MoveTo({
  ids,
  folds,
  now,
  onDone,
}: {
  ids: string[];
  folds: Fold[];
  now: string | null;
  onDone: () => void;
}) {
  const [name, setName] = useState(""),
    { busy, run } = useAct();
  const go = async (folderId: string | null) => {
    if (await run(() => call("mediaMove", { ids, folderId }), "انتقلت الملفات")) onDone();
  };
  return (
    <div className={`stackg ${busy ? "busy" : ""}`} style={{ gap: 14 }}>
      <div className="mvl">
        {[{ id: null, name: "المكتبة (برا المجلدات)", parentId: null }, ...flatFolders(folds)].map((f) => (
          <button
            type="button"
            key={f.id ?? "-"}
            className={f.parentId ? "in" : ""}
            disabled={busy || f.id === now}
            onClick={() => void go(f.id)}
          >
            <Ic n={f.id ? "folder" : "media"} />
            <Bd>{f.name}</Bd>
            {f.id === now && <small className="mut">هنا الحين</small>}
          </button>
        ))}
      </div>
      <form
        className="row"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await run(() => call("mediaFolderAdd", { name, ids }), "انضاف المجلد وانتقلت له الملفات"))
            onDone();
        }}
      >
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="أو اكتب اسم مجلد جديد"
          aria-label="اسم المجلد الجديد"
          maxLength={80}
          required
          style={{ flex: "1 1 200px" }}
        />
        <button className="btn">أضفه وانقلها</button>
      </form>
    </div>
  );
}
/** المكتبة مجلدات تفتحها مثل ملفات الجوال، أو مقسمة حسب المادة والنوع، ومعها بحث وترتيب */
export function MediaTable({
  list,
  folds,
  places,
  lessons,
}: {
  list: A[];
  folds: Fold[];
  places: Places;
  lessons: boolean;
}) {
  const [q, setQ] = useState(""),
    [kind, setKind] = useState(""),
    [by, setBy] = useState<"fold" | "course" | "kind" | "none">("fold"),
    [sort, setSort] = useState<"new" | "name" | "size">("new"),
    [del, setDel] = useState<A | null>(null),
    [up, setUp] = useState(false),
    [sel, setSel] = useState<Set<string> | null>(null),
    [put, setPut] = useState<A[] | null>(null),
    [shown, setShown] = useState(new Set<string>()),
    [see, setSee] = useState<{ id: string; play: boolean } | null>(null),
    [mv, setMv] = useState<string[] | null>(null),
    [mk, setMk] = useState(false),
    [fdel, setFdel] = useState(false),
    { busy, run } = useAct(),
    r = useRouter(),
    path = usePathname(),
    f = useSearchParams().get("f");
  // المجلد في الرابط، عشان زر الرجوع يطلع منه بدل ما يطلع من المكتبة
  const at = folds.find((x) => x.id === f) ?? null,
    up1 = at?.parentId ? (folds.find((x) => x.id === at.parentId) ?? null) : null,
    find = !!q.trim(),
    inFold = by === "fold" && !find,
    kids = (i: string | null) => folds.filter((x) => x.parentId === i),
    within = (i: string) => {
      const s = new Set([i, ...kids(i).map((x) => x.id)]);
      return list.filter((a) => a.folderId && s.has(a.folderId));
    },
    enter = (i: string | null) => {
      history.pushState(null, "", i ? `${path}?f=${i}` : path);
      setSel(null);
      scrollTo({ top: 0, behavior: "instant" });
    },
    sa = see && list.find((a) => a.id === see.id);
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
      (a) =>
        (inFold ? a.folderId === (at?.id ?? null) : true) &&
        (!find || `${a.name} ${a.uses.join(" ")}`.toLowerCase().includes(q.trim().toLowerCase())),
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
    by === "none" || by === "fold"
      ? find
        ? "نتائج البحث"
        : at
          ? "الملفات هنا"
          : folds.length
            ? "ملفات برا المجلدات"
            : "كل الملفات"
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
  const pathOf = (i: string) => {
      const x = folds.find((y) => y.id === i);
      return x ? folderPath(x, folds) : "";
    },
    tick = (i: string) => {
      const n = new Set(sel);
      if (n.has(i)) n.delete(i);
      else n.add(i);
      setSel(n);
    };
  const row = (a: A) => (
    <div className={`mdr ${sel?.has(a.id) ? "on" : ""}`} key={a.id}>
      {sel && (
        <input
          type="checkbox"
          checked={sel.has(a.id)}
          onChange={() => tick(a.id)}
          aria-label={`حدد ${a.name}`}
        />
      )}
      <button
        type="button"
        className="mdb"
        tabIndex={sel ? -1 : undefined}
        onClick={() => (sel ? tick(a.id) : setSee({ id: a.id, play: false }))}
      >
        <TypeIcon t={a.kind} />
        <span className="nm">
          <bdi>{a.name}</bdi>
          <span className="xs mut">
            {a.durationSec ? `${clock(a.durationSec)}، ` : ""}
            {bytes(a.size)}، {fdateS(new Date(a.at))}
          </span>
          {find && a.folderId && (
            <span className="xs mut">
              <Ic n="folder" /> <Bd>{pathOf(a.folderId)}</Bd>
            </span>
          )}
          <span className="xs mut">
            {!a.uses.length ? (
              "ما انضاف لدرس للحين"
            ) : a.uses.length === 1 ? (
              <Bd>{a.uses[0]}</Bd>
            ) : (
              `مستخدم في ${count(a.uses.length, "مكان", "مكانين", "أماكن", "مكانًا")}`
            )}
          </span>
          {a.status !== "ready" && (
            <span className={`chip ${STATUS_MEDIA[a.status][1]}`}>{STATUS_MEDIA[a.status][0]}</span>
          )}
          {a.error && (
            <>
              {" "}
              <span className="err">{a.error}</span>
            </>
          )}
        </span>
        {!sel && <Ic n="next" c="go" />}
      </button>
    </div>
  );
  const loose = list.filter((a) => !a.folderId && a.placed).length;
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
        <button type="button" className="btn pri" onClick={() => setUp(true)}>
          <Ic n="upload" /> رفع ملفات
        </button>
        {list.length > 1 && (
          <button
            type="button"
            className="btn"
            aria-pressed={!!sel}
            onClick={() => setSel(sel ? null : new Set())}
          >
            {sel ? "إلغاء التحديد" : "تحديد"}
          </button>
        )}
      </div>
      {inFold && (
        <>
          {at && (
            <div className="mpath">
              <nav className="row" aria-label="مكانك في المكتبة">
                <button type="button" onClick={() => enter(null)}>
                  المكتبة
                </button>
                {up1 && (
                  <>
                    <Ic n="next" />
                    <button type="button" onClick={() => enter(up1.id)}>
                      <Bd>{up1.name}</Bd>
                    </button>
                  </>
                )}
                <Ic n="next" />
                <b aria-current="page">
                  <Bd>{at.name}</Bd>
                </b>
              </nav>
              <span className="row" style={{ flexWrap: "nowrap" }}>
                <Rename
                  key={at.id + at.name}
                  name="mediaFolderSave"
                  id={at.id}
                  value={at.name}
                  field="name"
                  title="تغيير اسم المجلد"
                />
                <button
                  type="button"
                  className="btn icon danger"
                  onClick={() => setFdel(true)}
                  aria-label="حذف المجلد"
                >
                  <Ic n="trash" />
                </button>
              </span>
            </div>
          )}
          {(kids(at?.id ?? null).length > 0 || !at?.parentId) && (
            <div className="fgrid">
              {kids(at?.id ?? null)
                .sort((a, b) => a.name.localeCompare(b.name, "ar", { numeric: true }))
                .map((x) => {
                  const l = within(x.id),
                    n = kids(x.id).length;
                  return (
                    <button type="button" key={x.id} className="fcard" onClick={() => enter(x.id)}>
                      <Ic n="folder" />
                      <b>
                        <Bd>{x.name}</Bd>
                      </b>
                      <small className="mut">
                        {l.length ? files(l.length) : "فاضي"}
                        {n > 0 && `، ${count(n, "مجلد", "مجلدين", "مجلدات", "مجلدًا")}`}
                        {l.length > 0 && <span>{bytes(l.reduce((s, a) => s + a.size, 0))}</span>}
                      </small>
                    </button>
                  );
                })}
              {!at?.parentId && (
                <button type="button" className="fcard new" onClick={() => setMk(true)}>
                  <Ic n="plus" />
                  <b>مجلد جديد</b>
                </button>
              )}
            </div>
          )}
          {!at && loose > 0 && (
            <div className="alert info sm row">
              <span style={{ flex: "1 1 220px" }}>
                {files(loose)} مستخدمة في دروس وما لها مجلد. نقدر نرتبها لك: مجلد لكل مادة، وداخله مجلد لكل
                تشابتر.
              </span>
              <button
                type="button"
                className={`btn ${busy ? "busy" : ""}`}
                onClick={() =>
                  void run(
                    () => call("mediaSort"),
                    (x) => `ترتب ${files(x.moved)}`,
                  )
                }
              >
                رتّبها لي
              </button>
            </div>
          )}
        </>
      )}
      <div className="fchips" role="group" aria-label="نوع الملف">
        {KINDS.map(([k, t]) => (
          <button
            type="button"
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
            type="button"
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
            <option value="fold">المجلدات</option>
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
                <button type="button" className="btn" onClick={() => setShown(new Set([...shown, by + g]))}>
                  عرض الباقي ({v.length - cut.length})
                </button>
              </div>
            )}
          </details>
        );
      })}
      {!l.length && !(inFold && !at && list.length > 0) && (
        <Empty>
          {find || kind
            ? "ما لقينا ملفات بهذا البحث."
            : at
              ? "المجلد ما فيه ملفات. ارفع فيه، أو انقل له ملفات من المكتبة."
              : "ما فيه ملفات للحين. اضغط «رفع ملفات»."}
        </Empty>
      )}
      {sel && (
        <div className="abar sel" role="region" aria-label="الملفات المحددة">
          <b className="sm">{sel.size ? `${files(sel.size)} محدد` : "اختر الملفات"}</b>
          <button
            type="button"
            className="btn"
            onClick={() => setSel(sel.size === l.length ? new Set() : new Set(l.map((a) => a.id)))}
          >
            {sel.size === l.length ? "إلغاء الكل" : "تحديد الكل"}
          </button>
          <button
            type="button"
            className="btn pri"
            disabled={!sel.size}
            onClick={() => setPut(list.filter((a) => sel.has(a.id)))}
          >
            حطها في دروس
          </button>
          <button type="button" className="btn" disabled={!sel.size} onClick={() => setMv([...sel])}>
            <Ic n="folder" /> انقلها لمجلد
          </button>
        </div>
      )}
      {up && (
        <UploadMany
          places={places}
          lessons={lessons}
          folder={by === "fold" && at ? at : null}
          onClose={() => setUp(false)}
        />
      )}
      {mk && (
        <Modal title="مجلد جديد" onClose={() => setMk(false)}>
          <form
            className="form"
            onSubmit={async (e) => {
              e.preventDefault();
              const name = new FormData(e.currentTarget).get("n");
              if (await run(() => call("mediaFolderAdd", { name, parentId: at?.id ?? null }), "انضاف المجلد"))
                setMk(false);
            }}
          >
            <label>
              اسم المجلد
              <input name="n" required maxLength={80} autoFocus dir="auto" />
            </label>
            <div>
              <button className={`btn pri ${busy ? "busy" : ""}`}>أضف المجلد</button>
            </div>
          </form>
        </Modal>
      )}
      {fdel && at && (
        <Confirm
          title="حذف المجلد"
          text={
            <>
              ينحذف المجلد <bdi>{at.name}</bdi> بس. ملفاته ما تنحذف، تطلع{" "}
              {up1 ? "للمجلد اللي فوقه" : "للمكتبة برا المجلدات"}، والدروس ما تتأثر.
            </>
          }
          yes="احذف المجلد"
          busy={busy}
          onClose={() => setFdel(false)}
          onYes={async () => {
            if (await run(() => call("mediaFolderDelete", { id: at.id }), "انحذف المجلد")) {
              setFdel(false);
              enter(at.parentId);
            }
          }}
        />
      )}
      {mv && (
        <Modal title={mv.length > 1 ? `انقل ${files(mv.length)}` : "انقل الملف"} onClose={() => setMv(null)}>
          <MoveTo
            ids={mv}
            folds={folds}
            now={mv.length === 1 ? (list.find((a) => a.id === mv[0])?.folderId ?? null) : (at?.id ?? null)}
            onDone={() => {
              setMv(null);
              setSel(null);
              setSee(null);
            }}
          />
        </Modal>
      )}
      {sa && (
        <Modal wide={see.play} title={<bdi>{sa.name}</bdi>} onClose={() => setSee(null)}>
          <div className="stackg" style={{ gap: 14 }}>
            {see.play ? (
              <Preview a={sa} />
            ) : (
              sa.status === "ready" && (
                <button
                  type="button"
                  className="btn pri big"
                  onClick={() => setSee({ id: sa.id, play: true })}
                >
                  <Ic n={sa.kind === "video" ? "play" : "eye"} />{" "}
                  {sa.kind === "video" ? "شغّل المقطع" : "افتح الملف"}
                </button>
              )
            )}
            <dl className="kv">
              {(
                [
                  ["النوع", KINDS.find(([k]) => k === sa.kind)![1]],
                  ["الحجم", bytes(sa.size)],
                  ...(sa.durationSec ? [["المدة", <bdi key="d">{clock(sa.durationSec)}</bdi>]] : []),
                  ["انرفع", fdateS(new Date(sa.at))],
                  ["المجلد", <Bd key="f">{sa.folderId ? pathOf(sa.folderId) : "برا المجلدات"}</Bd>],
                ] as [string, React.ReactNode][]
              ).map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            <div>
              <b>وين مستخدم؟</b>
              {sa.uses.length ? (
                <ul className="uses">
                  {sa.uses.map((u) => (
                    <li key={u}>
                      <Bd>{u}</Bd>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mut sm" style={{ margin: 0 }}>
                  ما انضاف لدرس للحين، فتقدر تحذفه.
                </p>
              )}
            </div>
            <div className="row">
              <button type="button" className="btn" onClick={() => setMv([sa.id])}>
                <Ic n="folder" /> انقله لمجلد
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setSee(null);
                  setPut([sa]);
                }}
              >
                <Ic n="plus" /> حطه في درس
              </button>
              <Rename name="mediaRename" id={sa.id} value={sa.name} field="name" title="تغيير اسم الملف" />
              {!sa.uses.length && (
                <button
                  type="button"
                  className="btn icon danger"
                  onClick={() => {
                    setSee(null);
                    setDel(sa);
                  }}
                  aria-label={`حذف ${sa.name}`}
                >
                  <Ic n="trash" />
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}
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
