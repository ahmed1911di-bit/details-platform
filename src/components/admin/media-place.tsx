"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { bytes, count } from "@/lib/fmt";
import { fileTitle } from "@/lib/labels";
import { call, Modal, Switch, toast, useAct } from "../client";
import { Ic, TypeIcon } from "../ui";
import { Picks } from "./forms";
import type { Places } from "./quiz-place";
import { kindOf, uploadFile, type AssetLite, type MediaKind } from "./upload";

export type Dest = { courseIds: string[]; lessons: boolean; spots: Record<string, string> };
const none: Dest = { courseIds: [], lessons: false, spots: {} };
export const spotsOf = (d: Dest) =>
  d.lessons
    ? d.courseIds.flatMap((c) => {
        const [sectionId, f] = (d.spots[c] ?? "").split(":");
        return sectionId ? [{ sectionId, folderId: f || null }] : [];
      })
    : [];
const missingSpot = (d: Dest) => d.lessons && d.courseIds.some((c) => !d.spots[c]?.split(":")[0]);
/** وين تروح الملفات: مادة أو أكثر، ومع كل مادة القسم والمجلد إذا بينضاف كدرس */
function Where({
  places,
  lessons,
  d,
  set,
}: {
  places: Places;
  lessons: boolean;
  d: Dest;
  set: (d: Dest) => void;
}) {
  return (
    <div className="stackg" style={{ gap: 14 }}>
      <div>
        <b>لأي مادة؟</b>
        <p className="xs mut" style={{ margin: "0 0 8px" }}>
          اختر مادة أو أكثر. الملف ينرفع مرة وحدة وما يتكرر.
        </p>
        <Picks
          name="c"
          list={places.map((p) => ({ id: p.id, name: p.course }))}
          on={d.courseIds}
          onChange={(courseIds) => set({ ...d, courseIds })}
        />
      </div>
      {lessons && d.courseIds.length > 0 && (
        <div className="row" style={{ flexWrap: "nowrap" }}>
          <Switch on={d.lessons} set={(x) => set({ ...d, lessons: x })} label="أضفها كدروس" />
          <span>
            أضفها كدروس على طول
            <span className="xs mut" style={{ display: "block" }}>
              كل ملف يصير درس مسودة، وما يطلع للطلاب لين تنشره.
            </span>
          </span>
        </div>
      )}
      {lessons &&
        d.lessons &&
        places
          .filter((p) => d.courseIds.includes(p.id))
          .map((p) => {
            const [sec, fold] = (d.spots[p.id] ?? "").split(":"),
              s = p.sections.find((x) => x.id === sec),
              put = (v: string) => set({ ...d, spots: { ...d.spots, [p.id]: v } });
            return (
              <fieldset className="svq" key={p.id}>
                <legend>
                  <bdi>{p.course}</bdi>
                </legend>
                <div className="grid g2" style={{ gap: 12 }}>
                  <label className="fl">
                    القسم
                    <select value={sec ?? ""} onChange={(e) => put(`${e.target.value}:`)}>
                      <option value="" disabled>
                        اختر القسم
                      </option>
                      {p.sections.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  {!!s?.folders.length && (
                    <label className="fl">
                      المجلد
                      <select value={fold ?? ""} onChange={(e) => put(`${sec}:${e.target.value}`)}>
                        <option value="">بدون مجلد</option>
                        {s.folders.map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              </fieldset>
            );
          })}
    </div>
  );
}
const lessonsN = (n: number) => count(n, "درس واحد", "درسان", "دروس", "درسًا");
/** لملفات موجودة في المكتبة */
export function PlaceForm({
  places,
  lessons,
  files,
  onDone,
}: {
  places: Places;
  lessons: boolean;
  files: (AssetLite & { courseIds: string[] })[];
  onDone: () => void;
}) {
  const [d, setD] = useState<Dest>({ ...none, courseIds: files.length === 1 ? files[0].courseIds : [] }),
    { busy, run } = useAct();
  return (
    <form
      className="form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (missingSpot(d)) return toast("اختر القسم لكل مادة", true);
        if (
          await run(
            () =>
              call("mediaPlace", {
                files: files.map((f) => ({ id: f.id })),
                courseIds: d.courseIds,
                spots: spotsOf(d),
              }),
            (r) => (r.added ? `انضاف ${lessonsN(r.added)} كمسودة` : "ترتبت الملفات"),
          )
        )
          onDone();
      }}
    >
      <Where places={places} lessons={lessons} d={d} set={setD} />
      <div>
        <button className={`btn pri ${busy ? "busy" : ""}`}>حفظ</button>
      </div>
    </form>
  );
}
type Job = { key: string; file: File; kind: MediaKind; title: string; p: number; id?: string; err?: string };
/** رفع كم ملف مع بعض: يختارهم، يحدد وين يروحون، ثم ينرفعون بالترتيب */
export function UploadMany({
  places,
  lessons,
  folder,
  onClose,
}: {
  places: Places;
  lessons: boolean;
  /** المجلد المفتوح في المكتبة: الملفات تنزل فيه */
  folder: { id: string; name: string } | null;
  onClose: () => void;
}) {
  const [jobs, setJobs] = useState<Job[]>([]),
    [d, setD] = useState<Dest>(none),
    [st, setSt] = useState<"pick" | "run" | "done">("pick"),
    [over, setOver] = useState(false),
    r = useRouter(),
    live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  useEffect(() => {
    if (st !== "run") return;
    const f = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", f);
    return () => window.removeEventListener("beforeunload", f);
  }, [st]);
  const add = (fs: File[]) => {
    const ok = fs.flatMap((file) => {
      const kind = kindOf(file.name);
      if (!kind) {
        toast(`الملف ${file.name} غير مدعوم. المقبول: فيديو أو PDF أو HTML`, true);
        return [];
      }
      if (!file.size) {
        toast(`الملف ${file.name} فاضي`, true);
        return [];
      }
      return [{ key: crypto.randomUUID(), file, kind: kind as MediaKind, title: fileTitle(file.name), p: 0 }];
    });
    setJobs((l) => [
      ...l,
      ...ok.filter((j) => !l.some((x) => x.file.name === j.file.name && x.file.size === j.file.size)),
    ]);
  };
  const set = (key: string, v: Partial<Job>) =>
    live.current && setJobs((l) => l.map((j) => (j.key === key ? { ...j, ...v } : j)));
  const go = async () => {
    if (missingSpot(d)) return toast("اختر القسم لكل مادة", true);
    setSt("run");
    const done: { id: string; title: string }[] = [];
    let bad = 0,
      put = 0;
    for (const j of jobs) {
      if (j.id) continue;
      set(j.key, { err: undefined, p: 0 });
      try {
        const id = await uploadFile(j.file, j.kind, (p) => set(j.key, { p }));
        set(j.key, { id, p: 101 });
        done.push({ id, title: j.title });
      } catch (e) {
        bad++;
        set(j.key, { err: (e as Error).message });
      }
    }
    try {
      if (done.length && folder) await call("mediaMove", { ids: done.map((x) => x.id), folderId: folder.id });
      if (done.length && d.courseIds.length) {
        const x = await call("mediaPlace", { files: done, courseIds: d.courseIds, spots: spotsOf(d) });
        put = x.added;
      }
    } catch (e) {
      toast(`انرفعت الملفات، بس ما انحطت في مكانها: ${(e as Error).message}`, true);
    }
    r.refresh();
    if (!live.current) return;
    if (!bad) {
      toast(
        `${done.length > 1 ? "انرفعت كل الملفات" : "انرفع الملف"}${put ? `، وانضاف ${lessonsN(put)} كمسودة` : ""}`,
      );
      onClose();
    } else setSt("done");
  };
  const total = jobs.reduce((n, j) => n + j.file.size, 0),
    sent = jobs.reduce((n, j) => n + (Math.min(100, j.p) / 100) * j.file.size, 0),
    all = total ? Math.floor((sent / total) * 100) : 0,
    left = jobs.filter((j) => !j.id).length;
  return (
    <Modal
      wide
      title={
        folder ? (
          <>
            رفع ملفات في <bdi>{folder.name}</bdi>
          </>
        ) : (
          "رفع ملفات"
        )
      }
      onClose={() => {
        if (st === "run") return toast("خل النافذة مفتوحة لين يخلص الرفع", true);
        onClose();
      }}
    >
      <div className="stackg">
        {st === "pick" && (
          <label
            className={`drop ${over ? "over" : ""}`}
            style={{ padding: jobs.length ? 16 : 26 }}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              add([...e.dataTransfer.files]);
            }}
          >
            <input
              type="file"
              className="sr"
              multiple
              accept=".pdf,.html,.htm,video/*,.mkv"
              onChange={(e) => {
                add([...(e.target.files ?? [])]);
                e.target.value = "";
              }}
            />
            <Ic n="upload" /> <b>{jobs.length ? "أضف ملفات ثانية" : "اختر ملف أو أكثر"}</b>
            {!jobs.length && <div className="sm mut">فيديو حتى 10 GB، وPDF حتى 60 MB، وHTML حتى 20 MB</div>}
          </label>
        )}
        {jobs.length > 0 && (
          <div className="ups">
            {jobs.map((j) => (
              <div key={j.key}>
                <TypeIcon t={j.kind} />
                <div>
                  {d.lessons && st === "pick" ? (
                    <input
                      value={j.title}
                      onChange={(e) => set(j.key, { title: e.target.value })}
                      aria-label={`عنوان الدرس للملف ${j.file.name}`}
                      dir="auto"
                      maxLength={200}
                    />
                  ) : (
                    <bdi className="nm">{j.file.name}</bdi>
                  )}
                  <span className="xs mut">
                    {d.lessons && st === "pick" && (
                      <>
                        <bdi>{j.file.name}</bdi> ·{" "}
                      </>
                    )}
                    {bytes(j.file.size)}
                  </span>
                  {st !== "pick" && !j.err && (
                    <div className="prog">
                      <i style={{ width: `${Math.min(100, j.p)}%` }} />
                    </div>
                  )}
                  {j.err && <span className="err">{j.err}</span>}
                </div>
                {st === "pick" ? (
                  <button
                    type="button"
                    className="btn icon"
                    onClick={() => setJobs(jobs.filter((x) => x !== j))}
                    aria-label={`إزالة ${j.file.name}`}
                  >
                    <Ic n="x" />
                  </button>
                ) : (
                  <span className="sm">
                    {j.id ? (
                      <Ic n="check" c="donec" />
                    ) : j.err ? (
                      ""
                    ) : j.p > 0 ? (
                      `${Math.floor(Math.min(100, j.p))}%`
                    ) : (
                      "ينتظر"
                    )}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
        {st === "pick" && jobs.length > 0 && <Where places={places} lessons={lessons} d={d} set={setD} />}
        {st === "pick" ? (
          <div>
            <button type="button" className="btn pri big" disabled={!jobs.length} onClick={() => void go()}>
              <Ic n="upload" />{" "}
              {jobs.length > 1 ? `ارفع ${count(jobs.length, "ملف", "ملفين", "ملفات", "ملفًا")}` : "ارفع"}
            </button>
          </div>
        ) : st === "run" ? (
          <div className="alert info" role="status">
            نرفع الملفات، {all}%. خل الصفحة مفتوحة لين يخلص.
          </div>
        ) : (
          <div className="row">
            <button type="button" className="btn pri" onClick={() => void go()}>
              جرّب الباقي مرة ثانية ({left})
            </button>
            <button type="button" className="btn" onClick={onClose}>
              إغلاق
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}
