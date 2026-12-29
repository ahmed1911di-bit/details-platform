"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { count, questionsN } from "@/lib/fmt";
import { lineCount } from "@/lib/java";
import { BADGES, EXAM_KINDS, type Badge } from "@/lib/labels";
import { call, Confirm, Modal, Switch, toast, useAct } from "../client";
import { RichArea } from "./text-tools";
import { CodeView, type JFile } from "../code";
import { Ic, type ItemKind } from "../ui";
import { STATUS } from "./tree";
import { isMedia, MediaPicker, PICK, type AssetLite } from "./upload";

type Item = {
  id: string;
  type: ItemKind;
  title: string;
  status: keyof typeof STATUS;
  publishOn: string | null;
  isFree: boolean;
  tags: string[];
  mediaId: string | null;
  body: string;
  code: string;
  allowDownload: boolean;
  solutionItemId: string | null;
  badge: Badge | null;
  note: string;
};
type Exam = {
  kind: string;
  minutes: number | null;
  termLabel: string;
  doctor: string;
  chapters: number[];
  questionsMediaId: string | null;
  answersMediaId: string | null;
  bankExamId: string | null;
  videos: { mediaId: string; title: string }[];
};
const Card = ({ t, save, children }: { t: string; save?: () => void; children: React.ReactNode }) =>
  save ? (
    <form
      className="card stackg"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <h2 style={{ fontSize: 18, margin: 0 }}>{t}</h2>
      {children}
    </form>
  ) : (
    <div className="card stackg">
      <h2 style={{ fontSize: 18, margin: 0 }}>{t}</h2>
      {children}
    </div>
  );

export function ItemEditor({
  item,
  assets,
  codes,
  stamps,
  files,
  java,
  groups,
  courseId,
  exam,
  solves,
  back,
}: {
  item: Item;
  assets: AssetLite[];
  codes: { id: string; title: string }[];
  stamps: string;
  files: { mediaId: string; label: string }[];
  java: JFile[];
  groups: string[] | null;
  courseId: string;
  exam: Exam | null;
  /** الحلول التفاعلية في بنك المادة. on: مربوط باختبار ثاني */
  solves: { id: string; title: string; live: boolean; n: number; on: string | null }[];
  back: string;
}) {
  const [v, setV] = useState(item),
    [tags, setTags] = useState(item.tags.join("، ")),
    [st, setSt] = useState(stamps),
    [fl, setFl] = useState(files),
    [ex, setEx] = useState(exam),
    [del, setDel] = useState(false),
    { busy, run } = useAct(),
    r = useRouter();
  const set = (x: Partial<Item>) => setV((o) => ({ ...o, ...x })),
    cls = `btn pri ${busy ? "busy" : ""}`,
    dated = v.status === "scheduled" || v.status === "soon";
  const pdfs = assets.filter((a) => a.kind === "pdf");
  return (
    <>
      <form
        className="card form"
        onSubmit={(e) => {
          e.preventDefault();
          void run(
            () =>
              call("itemSave", {
                id: v.id,
                title: v.title,
                status: v.status,
                publishOn: v.publishOn || null,
                isFree: v.isFree,
                badge: v.badge,
                note: v.note,
                tags: tags
                  .split(/[,،]/)
                  .map((x) => x.trim())
                  .filter(Boolean),
                ...(isMedia(v.type) ? { mediaId: v.mediaId } : {}),
                ...(v.type === "html" ? { allowDownload: v.allowDownload } : {}),
                ...(v.type === "video" ? { solutionItemId: v.solutionItemId } : {}),
                ...(v.type === "text" || v.type === "video" ? { body: v.body, code: v.code } : {}),
              }),
            "تم حفظ العنصر",
          );
        }}
      >
        <label>
          العنوان
          <input
            value={v.title}
            onChange={(e) => set({ title: e.target.value })}
            required
            maxLength={200}
            dir="auto"
          />
        </label>
        <div className="grid g3" style={{ gap: 12 }}>
          <label>
            حالة النشر
            <select value={v.status} onChange={(e) => set({ status: e.target.value as Item["status"] })}>
              {Object.entries(STATUS).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          {dated && (
            <label>
              {v.status === "scheduled" ? "ينشر تلقائيًا بتاريخ" : "موعد النزول المتوقع (اختياري)"}
              <input
                type="date"
                value={v.publishOn ?? ""}
                onChange={(e) => set({ publishOn: e.target.value })}
                required={v.status === "scheduled"}
              />
            </label>
          )}
          <label>
            الوسوم (افصل بفاصلة)
            <input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="Lab، Generics" />
          </label>
          <label>
            علامة للطالب
            <select
              value={v.badge ?? ""}
              onChange={(e) => set({ badge: (e.target.value || null) as Badge | null })}
            >
              <option value="">بدون</option>
              {Object.entries(BADGES).map(([k, x]) => (
                <option key={k} value={k}>
                  {x.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          ملاحظة تظهر مع الدرس (اختياري)
          <input
            value={v.note}
            onChange={(e) => set({ note: e.target.value })}
            maxLength={500}
            placeholder="مثل: أضفت نقطة بعد الدقيقة 6:38، شيكوا عليها"
            dir="auto"
          />
        </label>
        <div className="row">
          <Switch on={v.isFree} set={(x) => set({ isFree: x })} label="معاينة مجانية" /> معاينة مجانية للزوار
        </div>
        {isMedia(v.type) && (
          <MediaPicker
            kind={v.type}
            value={v.mediaId}
            onChange={(mediaId) => set({ mediaId })}
            assets={assets}
            label={PICK[v.type].label}
          />
        )}
        {v.type === "html" && (
          <div className="row">
            <Switch on={v.allowDownload} set={(x) => set({ allowDownload: x })} label="السماح بالتحميل" />{" "}
            السماح للطالب بتحميل الملف
          </div>
        )}
        {v.type === "video" && (
          <label>
            ملفات حل Java المرتبطة بالفيديو
            <select
              value={v.solutionItemId ?? ""}
              onChange={(e) => set({ solutionItemId: e.target.value || null })}
            >
              <option value="">بدون</option>
              {codes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </label>
        )}
        {(v.type === "text" || v.type === "video") && (
          <>
            <div>
              <b>{v.type === "text" ? "الشرح" : "محتوى تحت الفيديو (اختياري)"}</b>
              <p className="sm mut" style={{ margin: "2px 0 8px" }}>
                شرح مكتوب، عناوين، نقاط، وأكواد Java بأي مكان.
              </p>
              <RichArea
                label="النص"
                value={v.body}
                set={(body) => set({ body })}
                rows={v.type === "text" ? 14 : 5}
                max={20_000}
              />
            </div>
            <label>
              كود Java في الآخر (اختياري)
              <textarea
                className="mono"
                dir="ltr"
                spellCheck={false}
                value={v.code}
                onChange={(e) => set({ code: e.target.value })}
                rows={v.type === "text" ? 10 : 3}
                style={{ whiteSpace: "pre", overflowX: "auto" }}
              />
            </label>
          </>
        )}
        <div className="row">
          <button className={cls}>حفظ العنصر</button>
          <span className="sp" />
          {v.type !== "survey" && (
            <button type="button" className="btn danger" onClick={() => setDel(true)}>
              <Ic n="trash" /> حذف العنصر
            </button>
          )}
        </div>
      </form>
      {v.type === "video" && (
        <Card
          t="الفواصل الزمنية"
          save={() => void run(() => call("stampsSave", { itemId: v.id, text: st }), "تم حفظ الفواصل")}
        >
          <label className="form">
            <span className="sm mut">
              سطر لكل فاصل: الوقت ثم الاسم. إذا سمّيت الفاصل Ex1 أو Ex2 ينفتح ملف الحل المرتبط بنفس الاسم.
            </span>
            <textarea
              className="mono"
              dir="ltr"
              value={st}
              onChange={(e) => setSt(e.target.value)}
              rows={6}
              placeholder={"00:00 Ex1\n11:56 Ex2"}
              aria-label="الفواصل الزمنية"
            />
          </label>
          <div>
            <button className={cls}>حفظ الفواصل</button>
          </div>
        </Card>
      )}
      {v.type === "code" && (
        <JavaFiles itemId={v.id} files={java} groups={groups} download={v.allowDownload} />
      )}
      {ex && (
        <Card
          t="حزمة الاختبار"
          save={() => void run(() => call("examSave", { itemId: v.id, ...ex }), "تم حفظ حزمة الاختبار")}
        >
          <div className="form">
            <div className="grid g3" style={{ gap: 12 }}>
              <label>
                النوع
                <select value={ex.kind} onChange={(e) => setEx({ ...ex, kind: e.target.value })}>
                  {EXAM_KINDS.map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
              <label>
                الفصل الدراسي
                <input
                  value={ex.termLabel}
                  onChange={(e) => setEx({ ...ex, termLabel: e.target.value })}
                  placeholder="الفصل الأول 2025"
                />
              </label>
              {ex.kind === "Quiz" && (
                <label>
                  الدكتور
                  <input
                    value={ex.doctor}
                    maxLength={60}
                    onChange={(e) => setEx({ ...ex, doctor: e.target.value })}
                    placeholder="د. فلان"
                  />
                </label>
              )}
            </div>
            <label>
              الـ Chapters اللي يغطيها
              <input
                dir="ltr"
                defaultValue={ex.chapters.join(", ")}
                onChange={(e) =>
                  setEx({
                    ...ex,
                    chapters: (e.target.value.match(/\d+/g) ?? [])
                      .map(Number)
                      .filter((n) => n > 0 && n <= 40),
                  })
                }
                placeholder="1, 2, 3"
              />
            </label>
            <label>
              اختبار تجريبي؟ اكتب مدته بالدقائق (للاختبارات السابقة اتركها فاضية)
              <input
                type="number"
                min={1}
                max={300}
                value={ex.minutes ?? ""}
                onChange={(e) => setEx({ ...ex, minutes: e.target.value ? Number(e.target.value) : null })}
                placeholder="60"
              />
              <span className="xs mut">
                إذا كتبتها يطلع في تبويب «تجريبية»، ومعه مؤقت، والحل يبقى مخفي لين يخلص.
              </span>
            </label>
            <div className="grid g2" style={{ gap: 12 }}>
              <MediaPicker
                kind="pdf"
                label="ورقة الأسئلة"
                value={ex.questionsMediaId}
                onChange={(x) => setEx({ ...ex, questionsMediaId: x })}
                assets={assets}
              />
              <MediaPicker
                kind="pdf"
                label="نموذج الإجابة"
                value={ex.answersMediaId}
                onChange={(x) => setEx({ ...ex, answersMediaId: x })}
                assets={assets}
              />
            </div>
            <div>
              <b>الحل التفاعلي</b>
              <p className="xs mut" style={{ margin: "2px 0 8px" }}>
                نفس الأسئلة يحلها الطالب في الموقع ويطلع له التصحيح. يطلع خيار تحت الاختبار في القائمة.
              </p>
              <select
                value={ex.bankExamId ?? ""}
                onChange={(e) => setEx({ ...ex, bankExamId: e.target.value || null })}
                aria-label="الحل التفاعلي"
              >
                <option value="">بدون</option>
                {solves.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.title} ({x.live ? "" : "مسودة، "}
                    {questionsN(x.n)}){x.on && x.on !== item.title ? `، مربوط الحين بـ ${x.on}` : ""}
                  </option>
                ))}
              </select>
              <div className="row" style={{ marginTop: 8 }}>
                {exam?.bankExamId && exam.bankExamId === ex.bankExamId ? (
                  <Link className="btn" href={`/admin/bank/exam/${ex.bankExamId}`}>
                    <Ic n="edit" /> عدّل أسئلته
                  </Link>
                ) : (
                  !ex.bankExamId && (
                    <button
                      type="button"
                      className={`btn ${busy ? "busy" : ""}`}
                      onClick={async () => {
                        const x = await run(
                          () =>
                            call("bankExamSave", {
                              courseId,
                              title: item.title.replace(/\s*\|\s*/g, " "),
                              kind: ex.minutes ? "mock" : "past",
                              examKind: ex.kind,
                              minutes: Math.max(5, ex.minutes ?? 60),
                              live: false,
                              isFree: false,
                            }),
                          undefined,
                          false,
                        );
                        if (
                          x &&
                          (await run(
                            () => call("examSave", { itemId: v.id, ...ex, bankExamId: x.id }),
                            "انربط الحل. أضف أسئلته وانشره",
                            false,
                          ))
                        )
                          r.push(`/admin/bank/exam/${x.id}`);
                      }}
                    >
                      <Ic n="plus" /> أنشئ حل تفاعلي جديد
                    </button>
                  )
                )}
              </div>
            </div>
            <b>فيديوهات الحل</b>
            {ex.videos.map((x, k) => (
              <div className="row" key={k}>
                <input
                  style={{ flex: "1 1 160px" }}
                  value={x.title}
                  onChange={(e) =>
                    setEx({
                      ...ex,
                      videos: ex.videos.map((y, j) => (j === k ? { ...y, title: e.target.value } : y)),
                    })
                  }
                  aria-label="عنوان الفيديو"
                />
                <bdi className="sm mut" style={{ flex: "1 1 120px" }}>
                  {assets.find((a) => a.id === x.mediaId)?.name ?? "ملف جديد"}
                </bdi>
                <button
                  type="button"
                  data-dirty="1"
                  className="btn icon danger"
                  onClick={() => setEx({ ...ex, videos: ex.videos.filter((_, j) => j !== k) })}
                  aria-label="إزالة"
                >
                  <Ic n="trash" />
                </button>
              </div>
            ))}
            <MediaPicker
              key={ex.videos.length}
              kind="video"
              label="إضافة فيديو حل"
              value={null}
              onChange={(id) =>
                id &&
                setEx({
                  ...ex,
                  videos: [...ex.videos, { mediaId: id, title: `حل السؤال ${ex.videos.length + 1}` }],
                })
              }
              assets={assets}
            />
          </div>
          <div>
            <button className={cls}>حفظ حزمة الاختبار</button>
          </div>
        </Card>
      )}
      {(v.type === "video" || v.type === "text") && (
        <Card
          t="الملفات المرفقة"
          save={() => void run(() => call("filesSave", { itemId: v.id, files: fl }), "تم حفظ المرفقات")}
        >
          {fl.map((f, k) => (
            <div className="row" key={k}>
              <input
                style={{ flex: "1 1 180px" }}
                value={f.label}
                onChange={(e) => setFl(fl.map((y, j) => (j === k ? { ...y, label: e.target.value } : y)))}
                aria-label="اسم الملف الظاهر"
              />
              <button
                type="button"
                data-dirty="1"
                className="btn icon danger"
                onClick={() => setFl(fl.filter((_, j) => j !== k))}
                aria-label="إزالة"
              >
                <Ic n="trash" />
              </button>
            </div>
          ))}
          <MediaPicker
            key={fl.length}
            kind="pdf"
            label="إضافة ملف PDF"
            value={null}
            onChange={(id) =>
              id && setFl([...fl, { mediaId: id, label: pdfs.find((p) => p.id === id)?.name ?? "ملف مرفق" }])
            }
            assets={assets}
          />
          <div>
            <button className={cls}>حفظ المرفقات</button>
          </div>
        </Card>
      )}
      {del && (
        <Confirm
          title="حذف العنصر"
          text={<>ينحذف «{v.title}» ومعه تقدّم الطلاب وملاحظاتهم عليه. الملف نفسه يبقى في المكتبة.</>}
          yes="احذف العنصر"
          busy={busy}
          onClose={() => setDel(false)}
          onYes={async () => {
            if (await run(() => call("itemDelete", { id: v.id }), "انحذف العنصر", false)) {
              r.push(back);
              r.refresh();
            }
          }}
        />
      )}
    </>
  );
}

const filesN = (n: number) => count(n, "ملف واحد", "ملفين", "ملفات", "ملفًا");
const b64 = (f: File) =>
  new Promise<string>((ok, no) => {
    const x = new FileReader();
    x.onload = () => ok(String(x.result).split(",")[1] ?? "");
    x.onerror = () => no(new Error("تعذّرت قراءة الملف"));
    x.readAsDataURL(f);
  });
/** ملفات الحل: كلها جنب بعض، أو كل اكسرسايز لحاله بمجموعة كلاسات تختارها */
function JavaFiles({
  itemId,
  files,
  groups,
  download,
}: {
  itemId: string;
  files: JFile[];
  groups: string[] | null;
  download: boolean;
}) {
  const { busy, run } = useAct(),
    [dl, setDl] = useState(download),
    [name, setName] = useState<{ from: string | null; v: string } | null>(null),
    [del, setDel] = useState<string | null>(null),
    cls = busy ? "busy" : "";
  const up = async (l: FileList | null, exercise?: string) => {
    if (!l?.length) return;
    const f = [...l];
    if (f.some((x) => x.size > 4e6)) return toast("الحد الأعلى 4 MB للملف", true);
    await run(
      async () =>
        call("javaUpload", {
          itemId,
          exercise,
          files: await Promise.all(f.map(async (x) => ({ name: x.name, b64: await b64(x) }))),
        }),
      (x) =>
        [x.added && `انضاف ${filesN(x.added)}`, x.replaced && `تحدّث ${filesN(x.replaced)}`]
          .filter(Boolean)
          .join("، "),
    );
  };
  const save = (g: string[] | null, msg: string, rename?: { from: string; to: string }) =>
    run(() => call("codeGroupsSave", { itemId, groups: g, rename }), msg);
  const put = (f: JFile, exercises: string[], msg: string) =>
    run(() => call("javaSave", { id: f.id, exercises }), msg);
  const drop = (f: JFile) => run(() => call("javaDelete", { id: f.id }), `انحذف ${f.name}`);
  const split = () => {
    const g = [...new Set(files.flatMap((f) => f.exercises))];
    void save(g.length ? g : ["Ex1"], "صار كل اكسرسايز لحاله");
  };
  const next = () => {
    for (let n = (groups?.length ?? 0) + 1; ; n++) if (!groups?.includes(`Ex${n}`)) return `Ex${n}`;
  };
  const Up = ({ ex, pri, children }: { ex?: string; pri?: boolean; children: React.ReactNode }) => (
    <label className={`btn ${pri ? "pri" : ""} ${cls}`}>
      <Ic n="upload" /> {children}
      <input
        type="file"
        multiple
        accept=".java,.zip"
        className="sr"
        onChange={(e) => {
          void up(e.target.files, ex);
          e.target.value = "";
        }}
      />
    </label>
  );
  const row = (f: JFile, l: JFile[], g?: string) => {
    const k = l.indexOf(f),
      other = f.exercises.filter((x) => x !== g);
    return (
      <div className="uline jrow" key={f.id}>
        <span className="jn">
          <bdi className="mono sm">{f.name}</bdi>
          <span className="xs mut">
            {lineCount(f.code)} سطر
            {groups
              ? other.length > 0 && (
                  <>
                    ، وفي <bdi>{other.join("، ")}</bdi>
                  </>
                )
              : f.exercises.length > 0 && (
                  <>
                    ، حل <bdi>{f.exercises.join("، ")}</bdi>
                  </>
                )}
          </span>
        </span>
        {[-1, 1].map((d) => (
          <button
            key={d}
            type="button"
            className="btn icon"
            disabled={!l[k + d]}
            aria-label={`${f.name} ${d < 0 ? "لأعلى" : "لأسفل"}`}
            onClick={() => {
              const ids = files.map((x) => x.id),
                a = ids.indexOf(f.id),
                b = ids.indexOf(l[k + d].id);
              [ids[a], ids[b]] = [ids[b], ids[a]];
              void run(() => call("javaOrder", { itemId, ids }), "تم الترتيب");
            }}
          >
            <Ic n={d < 0 ? "up" : "down"} />
          </button>
        ))}
        {g && other.length > 0 ? (
          <button
            type="button"
            className="btn icon"
            aria-label={`شيل ${f.name} من ${g}`}
            title={`شيله من ${g} بس`}
            onClick={() => void put(f, other, `انشال من ${g}، وباقي في ${other.join("، ")}`)}
          >
            <Ic n="x" />
          </button>
        ) : (
          <button
            type="button"
            className="btn icon danger"
            aria-label={`حذف ${f.name}`}
            onClick={() => void drop(f)}
          >
            <Ic n="trash" />
          </button>
        )}
      </div>
    );
  };
  const Add = ({ g }: { g: string }) => {
    const l = files.filter((f) => f.exercises.length && !f.exercises.includes(g));
    return (
      l.length > 0 && (
        <select
          className="fit"
          value=""
          aria-label={`أضف ملف موجود إلى ${g}`}
          onChange={(e) => {
            const f = l.find((x) => x.id === e.target.value);
            if (f) void put(f, [...f.exercises, g], `انضاف ${f.name} إلى ${g}`);
          }}
        >
          <option value="">+ ملف من اكسرسايز ثاني</option>
          {l.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name} ({f.exercises.join("، ")})
            </option>
          ))}
        </select>
      )
    );
  };
  const common = files.filter((f) => !f.exercises.length);
  return (
    <Card t="ملفات حل Java">
      <div className="opts2" role="radiogroup" aria-label="طريقة العرض">
        {(
          [
            [false, "كلها مع بعض", "الملفات جنب بعض في شريط واحد"],
            [true, "كل اكسرسايز لحاله", "الطالب يختار الاكسرسايز وتطلع ملفاته بس"],
          ] as const
        ).map(([k, t, d]) => (
          <button
            type="button"
            role="radio"
            key={t}
            className={cls}
            aria-checked={!!groups === k}
            onClick={() => !!groups !== k && (k ? split() : void save(null, "صارت كلها مع بعض"))}
          >
            <b>{t}</b>
            <small>{d}</small>
          </button>
        ))}
      </div>
      {!groups ? (
        <>
          <div>
            <Up pri>رفع ملفات .java أو ZIP</Up>
          </div>
          {files.map((f) => row(f, files))}
        </>
      ) : (
        <>
          {groups.map((g) => {
            const l = files.filter((f) => f.exercises.includes(g));
            return (
              <fieldset className="svq" key={g}>
                <legend>
                  <bdi>{g}</bdi>
                </legend>
                {l.map((f) => row(f, l, g))}
                {!l.length && (
                  <p className="sm mut" style={{ margin: 0 }}>
                    ما فيه ملفات للحين، وما يطلع للطالب لين ترفع له ملف.
                  </p>
                )}
                <div className="row" style={{ marginTop: 10 }}>
                  <Up ex={g}>رفع ملفات</Up>
                  <Add g={g} />
                  <span className="sp" />
                  <button
                    type="button"
                    className="btn icon"
                    aria-label={`تغيير اسم ${g}`}
                    onClick={() => setName({ from: g, v: g })}
                  >
                    <Ic n="edit" />
                  </button>
                  {groups.length > 1 && (
                    <button type="button" className="btn danger" onClick={() => setDel(g)}>
                      حذف <bdi>{g}</bdi>
                    </button>
                  )}
                </div>
              </fieldset>
            );
          })}
          {common.length > 0 && (
            <fieldset className="svq">
              <legend>مشتركة</legend>
              <p className="sm mut" style={{ margin: 0 }}>
                تطلع مع كل اكسرسايز. إذا تخص واحد بس اختره.
              </p>
              {common.map((f) => (
                <div key={f.id}>
                  {row(f, common)}
                  <div className="picks sm">
                    {groups.map((g) => (
                      <button
                        type="button"
                        key={g}
                        onClick={() => void put(f, [g], `صار ${f.name} في ${g} بس`)}
                      >
                        <bdi>{g}</bdi>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </fieldset>
          )}
          <div className="row">
            <button type="button" className="btn pri" onClick={() => setName({ from: null, v: next() })}>
              <Ic n="plus" /> اكسرسايز جديد
            </button>
            <Up>ملفات مشتركة بينها كلها</Up>
          </div>
        </>
      )}
      <div className="row">
        <Switch
          on={dl}
          set={(x) => {
            setDl(x);
            void run(
              () => call("itemSave", { id: itemId, allowDownload: x }),
              x ? "صار التحميل متاحًا للطلاب" : "أوقفنا التحميل، والنسخ متاح",
            );
          }}
          label="السماح بالتحميل"
        />{" "}
        السماح للطالب بالتحميل
      </div>
      <p className="mut sm" style={{ margin: 0 }}>
        الملف بنفس الاسم يتحدّث في مكانه. وإذا سمّيت الفاصل الزمني في فيديو الحل بنفس اسم الاكسرسايز، مثل Ex1،
        ينفتح حله مع ضغطة الفاصل.
      </p>
      {files.length > 0 && (
        <>
          <b>معاينة</b>
          <CodeView files={files} groups={groups} download={dl} />
        </>
      )}
      {name && (
        <Modal title={name.from ? "تغيير الاسم" : "اكسرسايز جديد"} onClose={() => setName(null)}>
          <form
            className="form"
            data-new="1"
            onSubmit={async (e) => {
              e.preventDefault();
              const t = name.v.trim(),
                l = groups ?? [];
              if (name.from === t) return setName(null);
              if (
                await (name.from
                  ? save(
                      l.map((x) => (x === name.from ? t : x)),
                      "تغيّر الاسم",
                      { from: name.from, to: t },
                    )
                  : save([...l, t], `انضاف ${t}`))
              )
                setName(null);
            }}
          >
            <label>
              الاسم
              <input
                dir="auto"
                value={name.v}
                onChange={(e) => setName({ ...name, v: e.target.value })}
                required
                maxLength={40}
                autoFocus
              />
            </label>
            <div>
              <button className={`btn pri ${cls}`}>{name.from ? "حفظ" : "إضافة"}</button>
            </div>
          </form>
        </Modal>
      )}
      {del && (
        <Confirm
          title={`حذف ${del}`}
          text="ينحذف الاكسرسايز وملفاته الخاصة فيه. الملفات الموجودة في اكسرسايز ثاني تبقى هناك."
          yes="احذفه"
          busy={busy}
          onClose={() => setDel(null)}
          onYes={async () => {
            if (
              await save(
                (groups ?? []).filter((x) => x !== del),
                `انحذف ${del}`,
              )
            )
              setDel(null);
          }}
        />
      )}
    </Card>
  );
}
