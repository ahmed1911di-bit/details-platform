"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useState } from "react";
import { count, elements } from "@/lib/fmt";
import { flatFolders, folderPath, type FolderRow } from "@/lib/folders";
import { call, Confirm, Modal, Switch, useAct } from "../client";
import { keepLists } from "../nav";
import { Bd, Ic, TYPE_LABEL, TypeIcon, type ItemKind } from "../ui";
import { HiddenChip, HideBtn } from "./hide";
import { isMedia, MediaPicker, PICK, type AssetLite } from "./upload";

type It = {
  id: string;
  type: ItemKind;
  title: string;
  status: "draft" | "published" | "scheduled" | "soon";
  publishOn: string | null;
  isFree: boolean;
  folderId: string | null;
  javaCount: number;
  media: string | null;
  hidden: boolean;
  /** عنوان فاصل، مو درس */
  dvd?: boolean;
};
type Fol = FolderRow & { hidden: boolean };
type Sec = { id: string; kind: string; title: string; hidden: boolean; folders: Fol[]; items: It[] };
export const STATUS = { draft: "مسودة", published: "منشور", scheduled: "مجدول", soon: "قريبًا" } as const;
/** الأقسام مقفلة لين يفتحها، وتبقى مثل ما تركها وهو يتنقل */
const OPEN = new Set<string>(),
  OKEY = "adm-open";
const keepOpen = () => {
  try {
    sessionStorage.setItem(OKEY, JSON.stringify([...OPEN]));
  } catch {
    /* بدون تخزين */
  }
};
type Drag = { kind: "sec" | "item" | "folder"; id: string; sec: string } | null;
const lines = (x: string) =>
  x
    .split("\n")
    .map((y) => y.trim())
    .filter(Boolean);
const moveIn = <T,>(l: T[], i: number, j: number) => {
  const x = [...l];
  const [m] = x.splice(i, 1);
  x.splice(j, 0, m);
  return x;
};

export function ContentTree({
  course,
  sections,
  template,
  assets,
}: {
  course: { id: string; slug: string; name: string; hidden: boolean; clone: boolean };
  sections: Sec[];
  template: string[];
  assets: AssetLite[];
}) {
  const [secs, setSecs] = useState(sections),
    [drag, setDrag] = useState<Drag>(null),
    [over, setOver] = useState(""),
    [box, setBox] = useState<string | null>(null),
    [val, setVal] = useState(""),
    [del, setDel] = useState<{ t: string; m: string; go: () => Promise<unknown> } | null>(null),
    [pick, setPick] = useState<Set<string>>(new Set());
  const { busy, run } = useAct(),
    r = useRouter(),
    [bank, setBank] = useState(false),
    [fol, setFol] = useState(""),
    [keep, setKeep] = useState(false),
    [before, setBefore] = useState(""),
    [tab, setTab] = useState(""),
    [into, setInto] = useState(""),
    names = () => lines(fol);
  useEffect(() => setSecs(sections), [sections]);
  // تحديث الصفحة أو الرجوع من المعاينة: الأقسام اللي كانت مفتوحة ترجع مفتوحة
  const [, redraw] = useState(0);
  useLayoutEffect(() => {
    try {
      const l = JSON.parse(sessionStorage.getItem(OKEY) ?? "[]") as string[];
      const n = OPEN.size;
      if (!keepLists()) {
        OPEN.clear();
        keepOpen();
        return redraw((x) => x + 1);
      }
      l.forEach((x) => OPEN.add(x));
      if (OPEN.size !== n) redraw((x) => x + 1);
    } catch {
      /* بدون تخزين */
    }
  }, []);
  const patch = (id: string, v: Partial<It>) =>
    setSecs((l) => l.map((s) => ({ ...s, items: s.items.map((i) => (i.id === id ? { ...i, ...v } : i)) })));
  const save = async (i: It, v: Partial<It>, msg: string) => {
    patch(i.id, v);
    if (!(await run(() => call("itemSave", { id: i.id, ...v }), msg))) patch(i.id, i);
  };
  const ordered = (s: Sec) => [
    ...s.items.filter((i) => !i.folderId),
    ...s.folders.flatMap((f) => s.items.filter((i) => i.folderId === f.id)),
  ];
  /** ينقل عنصرًا لقسم/مجلد قبل عنصر معيّن، أو في الآخر */
  const place = async (id: string, to: string, folderId: string | null, before: string | null) => {
    const item = secs.flatMap((s) => s.items).find((i) => i.id === id)!,
      old = secs;
    const next = secs.map((s) => {
      let items = s.items.filter((i) => i.id !== id);
      if (s.id === to) {
        const at = before ? items.findIndex((i) => i.id === before) : -1;
        items =
          at < 0
            ? [...items, { ...item, folderId }]
            : [...items.slice(0, at), { ...item, folderId }, ...items.slice(at)];
      }
      return { ...s, items };
    });
    setSecs(next);
    const order = ordered(next.find((s) => s.id === to)!).map((i) => i.id);
    if (!(await run(() => call("itemMove", { id, sectionId: to, folderId, order }), "تم حفظ الترتيب")))
      setSecs(old);
  };
  const bump = (s: Sec, i: It, d: number) => {
    const g = s.items.filter((x) => x.folderId === i.folderId),
      k = g.indexOf(i),
      o = g[k + d];
    if (!o) return;
    void place(i.id, s.id, i.folderId, d < 0 ? o.id : (g[k + 2]?.id ?? null));
  };
  const orderSecs = (l: Sec[]) => {
    const old = secs;
    setSecs(l);
    void run(
      () => call("sectionOrder", { courseId: course.id, ids: l.map((s) => s.id) }),
      "تم حفظ الترتيب",
    ).then((x) => x || setSecs(old));
  };
  const orderFolders = (s: Sec, l: Sec["folders"]) => {
    setSecs((a) => a.map((x) => (x.id === s.id ? { ...x, folders: l } : x)));
    void run(() => call("folderOrder", { sectionId: s.id, ids: l.map((f) => f.id) }), "تم ترتيب المجلدات");
  };
  /** المجلد يترتب بين اللي معه في نفس المستوى، واللي داخله يتحرك معه */
  const near = (s: Sec, f: Fol) => s.folders.filter((x) => x.parentId === f.parentId);
  const sortIn = (s: Sec, f: Fol, j: number) => {
    const l = near(s, f);
    orderFolders(s, flatFolders([...moveIn(l, l.indexOf(f), j), ...s.folders.filter((x) => !l.includes(x))]));
  };
  const drop = (sec: Sec, folderId: string | null, before: string | null) => {
    if (drag?.kind === "item" && drag.id !== before) void place(drag.id, sec.id, folderId, before);
    if (drag?.kind === "sec" && drag.id !== sec.id)
      orderSecs(
        moveIn(
          secs,
          secs.findIndex((s) => s.id === drag.id),
          secs.findIndex((s) => s.id === sec.id),
        ),
      );
    if (drag?.kind === "folder" && drag.sec === sec.id && folderId && folderId !== drag.id) {
      const f = sec.folders.find((x) => x.id === drag.id),
        to = sec.folders.find((x) => x.id === folderId);
      if (f && to && f.parentId === to.parentId) sortIn(sec, f, near(sec, f).indexOf(to));
    }
    setDrag(null);
    setOver("");
  };
  const dz = (key: string, sec: Sec, folderId: string | null, before: string | null) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!drag) return;
      e.preventDefault();
      e.stopPropagation();
      setOver(key);
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      drop(sec, folderId, before);
    },
  });
  const grab = (d: Drag) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      e.stopPropagation();
      e.dataTransfer.setData("text/plain", "x");
      e.dataTransfer.effectAllowed = "move";
      setDrag(d);
    },
    onDragEnd: () => {
      setDrag(null);
      setOver("");
    },
  });
  const ask = (k: string, v = "") => {
    setBox(k);
    setVal(v);
    setBefore("");
    setTab(secs.filter((x) => x.kind === "head").at(-1)?.id ?? "+");
    setBank(false);
    setKeep(false);
    setFol(k === "chapter" ? template.join("\n") : "");
  };
  /** العنوان يتحرك ومعه كل الأقسام اللي تحته */
  const blockEnd = (l: Sec[], i: number) => {
    let e = i + 1;
    while (e < l.length && l[e].kind !== "head") e++;
    return e;
  };
  const moveHead = (i: number, d: number) => {
    const e = blockEnd(secs, i),
      block = secs.slice(i, e),
      rest = [...secs.slice(0, i), ...secs.slice(e)];
    let at = i;
    if (d < 0) {
      at = i - 1;
      while (at > 0 && secs[at].kind !== "head") at--;
    } else at = e < secs.length ? i + blockEnd(secs, e) - e : i;
    if (at !== i) orderSecs([...rest.slice(0, at), ...block, ...rest.slice(at)]);
  };
  const heads = secs.filter((x) => x.kind === "head"),
    [tabName, setTabName] = useState("");
  /** نهاية التبويب: القسم الجديد يدخل قبل التبويب اللي بعده */
  const endOf = (id: string) => {
    const k = secs.findIndex((x) => x.id === id);
    return secs.slice(k + 1).find((x) => x.kind === "head")?.id ?? null;
  };
  const tools = (s: Sec, si: number) => (
    <span className="acts" onClick={(e) => e.preventDefault()}>
      <HideBtn
        kind="section"
        id={s.id}
        name={s.title}
        hidden={s.hidden}
        tab={s.kind === "head"}
        set={(hidden) => setSecs((l) => l.map((x) => (x.id === s.id ? { ...x, hidden } : x)))}
      />
      <button
        type="button"
        className="btn icon"
        onClick={() => ask(`sren:${s.id}`, s.title)}
        aria-label={s.kind === "head" ? "تعديل اسم التبويب" : "إعادة تسمية القسم"}
      >
        <Ic n="edit" />
      </button>
      <button
        type="button"
        className="btn icon"
        disabled={!si}
        onClick={() => (s.kind === "head" ? moveHead(si, -1) : orderSecs(moveIn(secs, si, si - 1)))}
        aria-label={s.kind === "head" ? "التبويب وأقسامه لأعلى" : "القسم لأعلى"}
      >
        <Ic n="up" />
      </button>
      <button
        type="button"
        className="btn icon"
        disabled={s.kind === "head" ? blockEnd(secs, si) === secs.length : si === secs.length - 1}
        onClick={() => (s.kind === "head" ? moveHead(si, 1) : orderSecs(moveIn(secs, si, si + 1)))}
        aria-label={s.kind === "head" ? "التبويب وأقسامه لأسفل" : "القسم لأسفل"}
      >
        <Ic n="down" />
      </button>
      <button
        type="button"
        className="btn icon danger"
        onClick={() =>
          setDel(
            s.kind === "head"
              ? {
                  t: "حذف التبويب",
                  m: `ينحذف تبويب «${s.title}» بس. أقسامه تبقى وتنضم للتبويب اللي قبله.`,
                  go: () => run(() => call("sectionDelete", { id: s.id }), "انحذف التبويب"),
                }
              : {
                  t: "حذف القسم",
                  m: `ينحذف «${s.title}» ومجلداته.`,
                  go: () => run(() => call("sectionDelete", { id: s.id }), "انحذف القسم"),
                },
          )
        }
        aria-label={s.kind === "head" ? "حذف التبويب" : "حذف القسم"}
      >
        <Ic n="trash" />
      </button>
    </span>
  );
  const form = (
    label: string,
    go: () => Promise<unknown>,
    msg: string,
    extra?: React.ReactNode,
    after?: React.ReactNode,
  ) => (
    <form
      className="form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await run(go, msg)) setBox(null);
      }}
    >
      {extra}
      <label>
        {label}
        <input
          value={val}
          onChange={(e) => setVal(e.target.value)}
          required
          maxLength={200}
          autoFocus
          dir="auto"
        />
      </label>
      {after}
      <div>
        <button className={`btn pri ${busy ? "busy" : ""}`}>حفظ</button>
      </div>
    </form>
  );

  /** مخفي بسبب اللي فوقه: تبويبه أو قسمه أو مجلده */
  const secShut = (s: Sec) => {
    if (s.kind === "head" || s.kind === "end") return false;
    return !!secs.slice(0, secs.indexOf(s)).findLast((x) => x.kind === "head")?.hidden;
  };
  const folShut = (s: Sec, id: string | null): boolean => {
    const f = s.folders.find((x) => x.id === id);
    return !!f && (f.hidden || folShut(s, f.parentId));
  };
  const real = (l: It[]) => l.filter((i) => !i.dvd).length;
  /** عنوان فاصل: يتعدل اسمه وينسحب مثل الدرس */
  const divider = (s: Sec, i: It) => (
    <div
      key={i.id}
      className={`trow tdvd ${i.folderId ? "inf" : ""} ${s.folders.find((f) => f.id === i.folderId)?.parentId ? "in2" : ""} ${drag?.id === i.id ? "drag" : ""} ${over === i.id ? "over" : ""}`}
      {...dz(i.id, s, i.folderId, i.id)}
    >
      <span className="hdl" {...grab({ kind: "item", id: i.id, sec: s.id })} title="اسحب العنوان">
        <Ic n="grip" />
      </span>
      <b className="tt">
        <Bd>{i.title}</Bd>
      </b>
      <span className="chip">عنوان فاصل</span>
      <span className="acts">
        <select
          value=""
          aria-label="انقل العنوان قبل درس"
          style={{ maxWidth: 190 }}
          onChange={(e) => void place(i.id, s.id, i.folderId, e.target.value)}
        >
          <option value="">انقله قبل…</option>
          {s.items
            .filter((x) => !x.dvd && x.folderId === i.folderId)
            .map((x) => (
              <option key={x.id} value={x.id}>
                {x.title}
              </option>
            ))}
        </select>
        <button type="button" className="btn icon" onClick={() => bump(s, i, -1)} aria-label="العنوان لأعلى">
          <Ic n="up" />
        </button>
        <button type="button" className="btn icon" onClick={() => bump(s, i, 1)} aria-label="العنوان لأسفل">
          <Ic n="down" />
        </button>
        <button
          type="button"
          className="btn icon"
          onClick={() => ask(`dren:${i.id}`, i.title)}
          aria-label={`تعديل العنوان ${i.title}`}
        >
          <Ic n="edit" />
        </button>
        <button
          type="button"
          className="btn icon danger"
          onClick={() => void run(() => call("dividerDelete", { id: i.id }), "انحذف العنوان، والدروس مكانها")}
          aria-label={`حذف العنوان ${i.title}`}
        >
          <Ic n="trash" />
        </button>
      </span>
    </div>
  );
  const row = (s: Sec, i: It) =>
    i.dvd ? (
      divider(s, i)
    ) : (
      <div
        key={i.id}
        className={`trow ${i.hidden || s.hidden || secShut(s) || folShut(s, i.folderId) ? "hid" : ""} ${i.folderId ? "inf" : ""} ${s.folders.find((f) => f.id === i.folderId)?.parentId ? "in2" : ""} ${drag?.id === i.id ? "drag" : ""} ${over === i.id ? "over" : ""}`}
        {...dz(i.id, s, i.folderId, i.id)}
      >
        <input
          type="checkbox"
          checked={pick.has(i.id)}
          onChange={(e) =>
            setPick((p) => {
              const n = new Set(p);
              if (e.target.checked) n.add(i.id);
              else n.delete(i.id);
              return n;
            })
          }
          aria-label={`حدد ${i.title}`}
          style={{ width: 20, height: 20, minHeight: 0, flex: "none" }}
        />
        <span className="hdl" {...grab({ kind: "item", id: i.id, sec: s.id })} title="اسحب العنصر">
          <Ic n="grip" />
        </span>
        <TypeIcon t={i.type} />
        <span className="tt">
          <Link href={`/admin/content/${i.id}`} style={{ color: "var(--ink)", fontWeight: 500 }}>
            <Bd>{i.title}</Bd>
          </Link>{" "}
          {isMedia(i.type) && i.media !== "ready" && (
            <span className={`chip ${i.media === "processing" ? "warn" : "bad"}`}>
              {!i.media ? "بدون ملف" : i.media === "processing" ? "يتجهز" : "الملف فيه مشكلة"}
            </span>
          )}
          {i.type === "code" && <span className="chip pri">{i.javaCount} ملف</span>}{" "}
          {i.hidden && <HiddenChip own />}
        </span>
        <span className="acts">
          <select
            value={i.status}
            onChange={(e) => {
              const status = e.target.value as It["status"];
              if (status === "scheduled" && !i.publishOn) {
                const d = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
                void save(i, { status, publishOn: d }, `الحالة: ${STATUS[status]}`);
              } else void save(i, { status }, `الحالة: ${STATUS[status]}`);
            }}
            aria-label="حالة النشر"
          >
            {Object.entries(STATUS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
          {(i.status === "scheduled" || i.status === "soon") && (
            <input
              type="date"
              value={i.publishOn ?? ""}
              onChange={(e) =>
                e.target.value && void save(i, { publishOn: e.target.value }, "تم حفظ التاريخ")
              }
              aria-label="تاريخ النزول"
            />
          )}
          <select
            value={i.folderId ? `f:${i.folderId}` : `s:${s.id}`}
            onChange={(e) => {
              const [k, id] = [e.target.value[0], e.target.value.slice(2)];
              const to = k === "s" ? id : secs.find((x) => x.folders.some((f) => f.id === id))!.id;
              void place(i.id, to, k === "f" ? id : null, null);
            }}
            aria-label="انقل إلى"
            style={{ maxWidth: 190 }}
          >
            {secs
              .filter((x) => x.kind !== "head" && (i.type !== "exam" || x.kind === "exams"))
              .map((x) => (
                <optgroup key={x.id} label={x.title}>
                  <option value={`s:${x.id}`}>{x.folders.length ? "بدون مجلد" : x.title}</option>
                  {x.folders.map((f) => (
                    <option key={f.id} value={`f:${f.id}`}>
                      {folderPath(f, x.folders)}
                    </option>
                  ))}
                </optgroup>
              ))}
          </select>
          {
            <label className="row xs" style={{ gap: 6 }}>
              مجاني{" "}
              <Switch
                on={i.isFree}
                set={(v) => void save(i, { isFree: v }, v ? "صار معاينة مجانية" : "ألغينا المعاينة المجانية")}
                label="معاينة مجانية"
              />
            </label>
          }
          <HideBtn
            kind="item"
            id={i.id}
            name={i.title}
            hidden={i.hidden}
            set={(hidden) => patch(i.id, { hidden })}
          />
          <button type="button" className="btn icon" onClick={() => bump(s, i, -1)} aria-label="أعلى">
            <Ic n="up" />
          </button>
          <button type="button" className="btn icon" onClick={() => bump(s, i, 1)} aria-label="أسفل">
            <Ic n="down" />
          </button>
          <Link className="btn icon" href={`/admin/content/${i.id}`} aria-label={`تعديل ${i.title}`}>
            <Ic n="edit" />
          </Link>
        </span>
      </div>
    );
  return (
    <>
      {course.clone && (
        <div className="alert warn">
          <span style={{ flex: "1 1 240px" }}>
            {"نسخة الفصل القادم، غير ظاهرة للطلاب. لما تجهز اعتمدها وتاخذ مكان المادة الحالية."}
          </span>
          {
            <>
              <button
                type="button"
                className="btn pri"
                onClick={() =>
                  setDel({
                    t: "اعتماد نسخة الفصل القادم",
                    m: "تاخذ النسخة مكان المادة الحالية للمشتركين الجدد. المشتركون الحاليون يكملون على النسخة السابقة.",
                    go: () =>
                      run(
                        () => call("cloneActivate", { courseId: course.id }),
                        (x) => {
                          r.push(`/admin/content?course=${x.slug}`);
                          return "تم اعتماد النسخة";
                        },
                      ),
                  })
                }
              >
                اعتماد النسخة
              </button>
              <button
                type="button"
                className="btn danger"
                onClick={() =>
                  setDel({
                    t: "حذف النسخة",
                    m: "تنحذف النسخة بكل عناصرها. الملفات تبقى في المكتبة.",
                    go: () =>
                      run(
                        () => call("cloneDelete", { courseId: course.id }),
                        () => {
                          r.push("/admin/content");
                          return "انحذفت النسخة";
                        },
                      ),
                  })
                }
              >
                حذف
              </button>
            </>
          }
        </div>
      )}
      <div className="row">
        <button
          type="button"
          className="btn pri"
          disabled={!secs.some((x) => x.kind !== "head")}
          onClick={() => setBox("item")}
        >
          <Ic n="plus" /> إضافة عنصر
        </button>
        <button type="button" className="btn" onClick={() => ask("chapter")}>
          <Ic n="plus" /> Chapter جديد
        </button>
        <button type="button" className="btn" onClick={() => ask("sec")}>
          <Ic n="plus" /> قسم جديد
        </button>
        <button type="button" className="btn" onClick={() => ask("head")}>
          <Ic n="plus" /> تبويب جديد
        </button>
        {!course.hidden && (
          <button type="button" className="btn" onClick={() => ask("clone")}>
            <Ic n="copy" /> نسخة للفصل القادم
          </button>
        )}
      </div>
      {pick.size > 0 && (
        <div className="alert info" style={{ position: "sticky", top: 72, zIndex: 20 }}>
          <b>{elements(pick.size)} محدد</b>
          <span className="sp" />
          <button
            type="button"
            className={`btn pri ${busy ? "busy" : ""}`}
            onClick={async () => {
              const x = await run(
                () => call("publishMany", { ids: [...pick] }),
                (y) => `انتشر ${y.published}${y.skipped ? `، وتخطينا ${y.skipped} غير جاهز أو منشور` : ""}`,
              );
              if (x) setPick(new Set());
            }}
          >
            نشر المحدد
          </button>
          {[true, false].map((hidden) => (
            <button
              type="button"
              key={`${hidden}`}
              className={`btn ${busy ? "busy" : ""}`}
              onClick={async () => {
                if (
                  await run(
                    () => call("contentHide", { kind: "item", ids: [...pick], hidden }),
                    (y) => `${hidden ? "انخفى" : "رجع للطلاب"} ${elements(y.n)}`,
                  )
                )
                  setPick(new Set());
              }}
            >
              <Ic n={hidden ? "eyeoff" : "eye"} /> {hidden ? "إخفاء" : "إظهار"}
            </button>
          ))}
          <select
            className="fit"
            value=""
            aria-label="انقل المحدد إلى"
            style={{ maxWidth: 210 }}
            onChange={async (e) => {
              const v = e.target.value;
              if (!v) return;
              const x = v.slice(2),
                to = v[0] === "s" ? x : secs.find((y) => y.folders.some((f) => f.id === x))!.id,
                ids = secs
                  .flatMap(ordered)
                  .filter((i) => pick.has(i.id))
                  .map((i) => i.id);
              if (
                await run(
                  () => call("itemsMove", { ids, sectionId: to, folderId: v[0] === "f" ? x : null }),
                  (y) => `انتقل ${elements(y.moved)}`,
                )
              )
                setPick(new Set());
            }}
          >
            <option value="">انقل المحدد إلى…</option>
            {secs
              .filter((x) => x.kind !== "head")
              .map((x) => (
                <optgroup key={x.id} label={x.title}>
                  <option value={`s:${x.id}`}>{x.folders.length ? "بدون مجلد" : x.title}</option>
                  {x.folders.map((f) => (
                    <option key={f.id} value={`f:${f.id}`}>
                      {folderPath(f, x.folders)}
                    </option>
                  ))}
                </optgroup>
              ))}
          </select>
          <button type="button" className="btn" onClick={() => setPick(new Set())}>
            إلغاء التحديد
          </button>
        </div>
      )}
      <p className="sm mut row" style={{ margin: 0, gap: 6 }}>
        <Ic n="eye" /> العين تخفي أي تبويب أو قسم أو مجلد أو درس عن الطلاب مع كل اللي داخله، وترجّعه مثل ما
        كان.
      </p>
      <div className="tree">
        {secs.map((s, si) =>
          s.kind === "head" ? (
            <div
              key={s.id}
              className={`shead ${s.hidden ? "hid" : ""} ${over === s.id && drag?.kind === "sec" ? "over" : ""}`}
              onDragOver={(e) => {
                if (drag?.kind === "sec") {
                  e.preventDefault();
                  setOver(s.id);
                }
              }}
              onDrop={(e) => {
                if (drag?.kind === "sec") {
                  e.preventDefault();
                  drop(s, null, null);
                }
              }}
            >
              <span className="hdl" {...grab({ kind: "sec", id: s.id, sec: s.id })} title="اسحب التبويب">
                <Ic n="grip" />
              </span>
              <b>
                <Bd>{s.title}</Bd>
              </b>
              <span className="chip pri">تبويب</span>
              {s.hidden && <HiddenChip own />}
              <span className="sp" />
              {tools(s, si)}
            </div>
          ) : (
            <details
              key={s.id}
              open={OPEN.has(s.id)}
              onToggle={(e) => {
                if (e.target !== e.currentTarget) return;
                if (e.currentTarget.open) OPEN.add(s.id);
                else OPEN.delete(s.id);
                keepOpen();
              }}
              className={`sec ${s.hidden || secShut(s) ? "hid" : ""} ${over === s.id && drag?.kind === "sec" ? "over" : ""}`}
              onDragOver={(e) => {
                if (drag?.kind === "sec") {
                  e.preventDefault();
                  setOver(s.id);
                }
              }}
              onDrop={(e) => {
                if (drag?.kind === "sec") {
                  e.preventDefault();
                  drop(s, null, null);
                }
              }}
            >
              <summary className="sech" style={{ flexWrap: "wrap" }}>
                <span className="hdl" {...grab({ kind: "sec", id: s.id, sec: s.id })} title="اسحب القسم">
                  <Ic n="grip" />
                </span>
                <b style={{ flex: "1 1 160px" }}>
                  <Bd>{s.title}</Bd>
                </b>
                {(s.hidden || secShut(s)) && <HiddenChip own={s.hidden} />}
                <span className="xs mut">{elements(real(s.items))}</span>
                {tools(s, si)}
                <span className="chev">
                  <Ic n="chev" />
                </span>
              </summary>
              <div className="secb">
                <div className="fhd">
                  <span className="sp" />
                  <button type="button" className="btn" onClick={() => ask(`fadd:${s.id}`)}>
                    <Ic n="folder" /> مجلد جديد
                  </button>
                  <button type="button" className="btn" onClick={() => ask(`dadd:${s.id}`)}>
                    <Ic n="plus" /> عنوان فاصل
                  </button>
                </div>
                {s.items.filter((i) => !i.folderId).map((i) => row(s, i))}
                {s.folders.map((f) => {
                  const l = s.items.filter((i) => i.folderId === f.id),
                    subs = s.folders.filter((x) => x.parentId === f.id),
                    all = real(l) + real(s.items.filter((i) => subs.some((x) => x.id === i.folderId))),
                    sib = near(s, f),
                    fi = sib.indexOf(f);
                  return (
                    <div key={f.id}>
                      <div
                        className={`fhd ${s.hidden || secShut(s) || folShut(s, f.id) ? "hid" : ""} ${f.parentId ? "sub" : ""} ${over === f.id ? "over" : ""}`}
                        {...dz(f.id, s, f.id, l[0]?.id ?? null)}
                      >
                        <span
                          className="hdl"
                          {...grab({ kind: "folder", id: f.id, sec: s.id })}
                          title="اسحب المجلد"
                        >
                          <Ic n="grip" />
                        </span>
                        <Ic n="folder" />
                        <b style={{ flex: 1 }}>
                          <Bd>{f.name}</Bd>
                        </b>
                        {folShut(s, f.id) && <HiddenChip own={f.hidden} />}
                        <span className="xs mut">{elements(all)}</span>
                        <HideBtn
                          kind="folder"
                          id={f.id}
                          name={f.name}
                          hidden={f.hidden}
                          set={(hidden) =>
                            setSecs((l) =>
                              l.map((x) => ({
                                ...x,
                                folders: x.folders.map((y) => (y.id === f.id ? { ...y, hidden } : y)),
                              })),
                            )
                          }
                        />
                        <button
                          type="button"
                          className="btn icon"
                          onClick={() => ask(`dadd:${s.id}:${f.id}`)}
                          aria-label={`عنوان فاصل داخل ${f.name}`}
                          title="عنوان فاصل"
                        >
                          <Ic n="text" />
                        </button>
                        {!f.parentId && (
                          <button
                            type="button"
                            className="btn icon"
                            onClick={() => ask(`fadd:${s.id}:${f.id}`)}
                            aria-label={`مجلد جديد داخل ${f.name}`}
                            title="مجلد داخله"
                          >
                            <Ic n="plus" />
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn icon"
                          onClick={() => {
                            ask(`fren:${f.id}`, f.name);
                            setInto(f.parentId ?? "");
                          }}
                          aria-label={`تعديل ${f.name}`}
                          title="الاسم والمكان"
                        >
                          <Ic n="edit" />
                        </button>
                        <button
                          type="button"
                          className="btn icon"
                          disabled={!fi}
                          onClick={() => sortIn(s, f, fi - 1)}
                          aria-label="المجلد لأعلى"
                        >
                          <Ic n="up" />
                        </button>
                        <button
                          type="button"
                          className="btn icon"
                          disabled={fi === sib.length - 1}
                          onClick={() => sortIn(s, f, fi + 1)}
                          aria-label="المجلد لأسفل"
                        >
                          <Ic n="down" />
                        </button>
                        <button
                          type="button"
                          className="btn icon danger"
                          onClick={() =>
                            setDel({
                              t: "حذف المجلد",
                              m: [
                                `ينحذف مجلد «${f.name}».`,
                                real(l) && `عناصره (${real(l)}) ما تنحذف، وتنتقل لـ «بدون مجلد».`,
                                subs.length && "والمجلدات اللي داخله تبقى بعناصرها، وتطلع برا.",
                              ]
                                .filter(Boolean)
                                .join(" "),
                              go: () => run(() => call("folderDelete", { id: f.id }), "انحذف المجلد"),
                            })
                          }
                          aria-label={`حذف ${f.name}`}
                        >
                          <Ic n="trash" />
                        </button>
                      </div>
                      {l.map((i) => row(s, i))}
                      {!l.length && !subs.length && (
                        <div
                          className={`fempty ${f.parentId ? "in2" : ""} ${over === `e${f.id}` ? "over" : ""}`}
                          {...dz(`e${f.id}`, s, f.id, null)}
                        >
                          اسحب العناصر هنا
                        </div>
                      )}
                    </div>
                  );
                })}
                {!s.items.length && !s.folders.length && (
                  <div className="fempty" {...dz(`e${s.id}`, s, null, null)}>
                    القسم فاضي
                  </div>
                )}
              </div>
            </details>
          ),
        )}
      </div>
      {box === "chapter" && (
        <Modal title="Chapter جديد" onClose={() => setBox(null)}>
          {form(
            "اسم الـ Chapter بدون رقم، مثل: Recursion",
            () => call("chapterAdd", { courseId: course.id, title: val, folders: names(), keep }),
            "انضاف الـ Chapter",
            undefined,
            <>
              <label>
                المجلدات اللي بينفتح فيها، كل مجلد في سطر
                <textarea value={fol} onChange={(e) => setFol(e.target.value)} rows={4} dir="auto" />
              </label>
              <label className="chkrow">
                <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> خلّ هذي
                المجلدات تطلع مع كل Chapter جديد
              </label>
            </>,
          )}
        </Modal>
      )}
      {box === "sec" && (
        <Modal title="قسم جديد" onClose={() => setBox(null)}>
          {form(
            "اسم القسم، اكتبه مثل ما تبي",
            () =>
              call("sectionAdd", {
                courseId: course.id,
                kind: bank ? "exams" : "tutorials",
                title: val,
                folders: names(),
                ...(tab === "+" ? { tab: tabName } : { before: endOf(tab) }),
              }),
            "انضاف القسم",
            undefined,
            <>
              <label>
                في أي تبويب يطلع؟
                <select value={tab} onChange={(e) => setTab(e.target.value)}>
                  {heads.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.title}
                    </option>
                  ))}
                  <option value="+">تبويب جديد جنبهم</option>
                </select>
              </label>
              {tab === "+" && (
                <label>
                  اسم التبويب الجديد
                  <input
                    value={tabName}
                    onChange={(e) => setTabName(e.target.value)}
                    required
                    maxLength={40}
                    dir="auto"
                    placeholder="ملخصات"
                  />
                  <span className="xs mut">
                    يطلع يسار التبويبات الموجودة، والطالب يسحب الشريط يمين ويسار.
                  </span>
                </label>
              )}
              <label>
                مجلدات داخله، كل مجلد في سطر (اختياري)
                <textarea
                  value={fol}
                  onChange={(e) => setFol(e.target.value)}
                  rows={3}
                  dir="auto"
                  placeholder={"ملخصات\nمراجعات"}
                />
              </label>
              <div className="row" style={{ flexWrap: "nowrap" }}>
                <Switch on={bank} set={setBank} label="يطلع في بنك الاختبارات" />
                <span style={{ flex: 1 }}>
                  قسم اختبارات سابقة
                  <span className="xs mut" style={{ display: "block" }}>
                    فعّله إذا بتحط فيه اختبارات سابقة، عشان تطلع في بنك الاختبارات. وإذا لا اتركه، وحط في القسم
                    أي شيء: فيديو، ملف، نص، كود أو كويز.
                  </span>
                </span>
              </div>
            </>,
          )}
        </Modal>
      )}
      {box === "head" && (
        <Modal title="تبويب جديد" onClose={() => setBox(null)}>
          {form(
            "اسم التبويب، مثل: ملخصات",
            () =>
              call("sectionAdd", { courseId: course.id, kind: "head", title: val, before: before || null }),
            "انضاف التبويب",
            <p className="mut sm" style={{ margin: 0 }}>
              التبويبات هي الأزرار اللي جنب بعض في صفحة المادة (التشابترز، الاختبارات، إضافي). التبويب ما يطلع
              للطلاب لين تضيف فيه قسم.
            </p>,
            <label>
              مكانه
              <select value={before} onChange={(e) => setBefore(e.target.value)}>
                <option value="">آخر واحد يسار</option>
                {heads.map((x) => (
                  <option key={x.id} value={x.id}>
                    قبل «{x.title}»
                  </option>
                ))}
              </select>
            </label>,
          )}
        </Modal>
      )}
      {box === "clone" && (
        <Modal title="نسخ هيكل المادة" onClose={() => setBox(null)}>
          {form(
            "اسم الفصل القادم",
            () =>
              call("cloneCourse", { courseId: course.id, label: val }).then((x) => {
                r.push(`/admin/content?course=${x.slug}`);
                return x;
              }),
            "تم نسخ الهيكل كمسودات",
            <p className="mut sm" style={{ margin: 0 }}>
              تتكون نسخة بنفس الأقسام والمجلدات والعناصر كمسودات، والملفات مربوطة من المكتبة بدون تكرار.
              الطلاب ما يشوفونها لين تعتمدها.
            </p>,
          )}
        </Modal>
      )}
      {box?.startsWith("fadd:") &&
        (() => {
          const [, sid, fid] = box.split(":"),
            up = secs.find((x) => x.id === sid)?.folders.find((f) => f.id === fid),
            l = lines(val);
          return (
            <Modal
              title={
                up ? (
                  <>
                    مجلد داخل «<Bd>{up.name}</Bd>»
                  </>
                ) : (
                  "مجلد جديد"
                )
              }
              onClose={() => setBox(null)}
            >
              <form
                className="form"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (
                    await run(
                      () =>
                        call("folderAdd", {
                          sectionId: sid,
                          names: l,
                          parentId: fid ?? null,
                          subs: !up && keep ? names() : [],
                        }),
                      (x) => `انضاف ${count(x.added, "مجلد", "مجلدين", "مجلدات", "مجلدًا")}`,
                    )
                  )
                    setBox(null);
                }}
              >
                <label>
                  اسم المجلد
                  <textarea
                    value={val}
                    onChange={(e) => setVal(e.target.value)}
                    required
                    rows={3}
                    autoFocus
                    dir="auto"
                    placeholder={
                      up ? template.join("\n") : "Part 1 | Singly Linked List\nPart 2 | Doubly Linked List"
                    }
                  />
                  <span className="xs mut">تبي أكثر من مجلد؟ اكتب كل واحد في سطر.</span>
                </label>
                {!up && (
                  <>
                    <div className="row" style={{ flexWrap: "nowrap" }}>
                      <Switch
                        on={keep}
                        set={(x) => {
                          setKeep(x);
                          if (x && !fol) setFol(template.join("\n"));
                        }}
                        label="حط داخله مجلدات"
                      />
                      <span style={{ flex: 1 }}>
                        حط داخل كل واحد مجلدات
                        <span className="xs mut" style={{ display: "block" }}>
                          مثل: {template.join("، ")}
                        </span>
                      </span>
                    </div>
                    {keep && (
                      <label>
                        المجلدات اللي داخله، كل واحد في سطر
                        <textarea value={fol} onChange={(e) => setFol(e.target.value)} rows={4} dir="auto" />
                      </label>
                    )}
                  </>
                )}
                <div>
                  <button className={`btn pri ${busy ? "busy" : ""}`}>إضافة</button>
                </div>
              </form>
            </Modal>
          );
        })()}
      {box?.startsWith("fren:") &&
        (() => {
          const fid = box.slice(5),
            s = secs.find((x) => x.folders.some((f) => f.id === fid));
          if (!s) return null;
          const has = s.folders.some((f) => f.parentId === fid),
            tops = s.folders.filter((f) => !f.parentId && f.id !== fid);
          return (
            <Modal title="تعديل المجلد" onClose={() => setBox(null)}>
              {form(
                "الاسم",
                () => call("folderSave", { id: fid, name: val, parentId: into || null }),
                "تم الحفظ",
                undefined,
                has ? (
                  <p className="xs mut" style={{ margin: 0 }}>
                    هذا المجلد داخله مجلدات، فيبقى في القسم مباشرة.
                  </p>
                ) : (
                  tops.length > 0 && (
                    <label>
                      مكانه
                      <select value={into} onChange={(e) => setInto(e.target.value)}>
                        <option value="">في القسم مباشرة</option>
                        {tops.map((f) => (
                          <option key={f.id} value={f.id}>
                            داخل {f.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )
                ),
              )}
            </Modal>
          );
        })()}
      {box?.startsWith("dadd:") && (
        <Modal title="عنوان فاصل" onClose={() => setBox(null)}>
          {form(
            "العنوان، مثل: السلايدات",
            () => {
              const [, sectionId, folderId] = box.split(":");
              return call("dividerAdd", {
                sectionId,
                folderId: folderId ?? null,
                title: val,
                before: before || null,
              });
            },
            "انضاف العنوان",
            <p className="mut sm" style={{ margin: 0 }}>
              يطلع للطالب كعنوان بين المقاطع، وكل اللي تحته يتبع له لين العنوان اللي بعده.
            </p>,
            <label>
              يطلع قبل
              <select value={before} onChange={(e) => setBefore(e.target.value)}>
                <option value="">في الآخر، بعد كل الدروس</option>
                {secs
                  .find((x) => x.id === box.split(":")[1])
                  ?.items.filter((x) => !x.dvd && x.folderId === (box.split(":")[2] ?? null))
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.title}
                    </option>
                  ))}
              </select>
            </label>,
          )}
        </Modal>
      )}
      {box?.startsWith("dren:") && (
        <Modal title="تعديل العنوان" onClose={() => setBox(null)}>
          {form("العنوان", () => call("dividerSave", { id: box.slice(5), title: val }), "تم الحفظ")}
        </Modal>
      )}
      {box?.startsWith("sren:") && (
        <Modal title="تعديل الاسم" onClose={() => setBox(null)}>
          {form("الاسم", () => call("sectionRename", { id: box.slice(5), title: val }), "تم الحفظ")}
        </Modal>
      )}
      {box === "item" && (
        <AddItem secs={secs.filter((x) => x.kind !== "head")} assets={assets} onClose={() => setBox(null)} />
      )}
      {del && (
        <Confirm
          title={del.t}
          text={del.m}
          yes={del.t}
          busy={busy}
          onClose={() => setDel(null)}
          onYes={async () => {
            await del.go();
            setDel(null);
          }}
        />
      )}
    </>
  );
}

function AddItem({ secs, assets, onClose }: { secs: Sec[]; assets: AssetLite[]; onClose: () => void }) {
  const [sec, setSec] = useState(secs.find((s) => s.kind === "chapter")?.id ?? secs[0].id),
    s = secs.find((x) => x.id === sec)!,
    [folder, setFolder] = useState(s.folders[0]?.id ?? ""),
    [type, setType] = useState<ItemKind>("video"),
    [title, setTitle] = useState(""),
    [media, setMedia] = useState<string | null>(null),
    { busy, run } = useAct(),
    r = useRouter();
  const kinds: ItemKind[] =
      s.kind === "exams"
        ? ["exam", "video", "pdf", "html", "text", "code", "quiz"]
        : ["video", "pdf", "html", "text", "code", "quiz"],
    t = kinds.includes(type) ? type : kinds[0];
  return (
    <Modal title="إضافة عنصر" onClose={onClose}>
      <form
        className="form"
        onSubmit={async (e) => {
          e.preventDefault();
          const x = await run(
            () =>
              call("itemAdd", {
                sectionId: sec,
                folderId: folder || null,
                type: t,
                title,
                mediaId: isMedia(t) ? media : null,
              }),
            "انضاف العنصر كمسودة",
          );
          if (x) {
            onClose();
            if (!isMedia(t)) r.push(t === "quiz" ? `/admin/quizzes/${x.id}` : `/admin/content/${x.id}`);
          }
        }}
      >
        <div className="grid g2" style={{ gap: 12 }}>
          <label>
            القسم
            <select
              value={sec}
              onChange={(e) => {
                setSec(e.target.value);
                setFolder(secs.find((x) => x.id === e.target.value)?.folders[0]?.id ?? "");
              }}
            >
              {secs.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.title}
                </option>
              ))}
            </select>
          </label>
          {s.folders.length > 0 && (
            <label>
              المجلد
              <select value={folder} onChange={(e) => setFolder(e.target.value)}>
                <option value="">بدون مجلد</option>
                {s.folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {folderPath(f, s.folders)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            النوع
            <select
              value={t}
              onChange={(e) => {
                setType(e.target.value as ItemKind);
                setMedia(null);
              }}
            >
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {TYPE_LABEL[k]}
                  {k === "html" ? " (HTML)" : ""}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          العنوان
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            maxLength={200}
            dir="auto"
            placeholder="Chapter 7 (Part 3) | Processing Arrays"
          />
        </label>
        {isMedia(t) && (
          <MediaPicker
            key={t}
            kind={t}
            value={media}
            onChange={setMedia}
            assets={assets}
            label={PICK[t].label}
          />
        )}
        <div>
          <button className={`btn pri ${busy ? "busy" : ""}`}>إضافة العنصر</button>
        </div>
      </form>
    </Modal>
  );
}
