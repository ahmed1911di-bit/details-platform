"use client";
import { useMemo, useState } from "react";
import type { PlanStep, StepKind } from "@/db/schema";
import { count, elements, minutesN } from "@/lib/fmt";
import { shortTitle, STEP_KINDS } from "@/lib/labels";
import { Modal } from "../client";
import type { IconName } from "../icons";
import { Bd, Ic, TypeIcon, type ItemKind } from "../ui";

export type PickItem = {
  id: string;
  title: string;
  type: ItemKind;
  sec: number;
  soon: boolean;
  drill: boolean;
};
/** المادة مرتبة للاختيار: التبويب أو التشابتر، وداخله مجلداته */
export type PickSec = {
  id: string;
  title: string;
  number: number | null;
  groups: { title: string; items: PickItem[] }[];
};
type Filter = "all" | "video" | "lab" | "quiz" | "file";
const isLab = (g: string, i: PickItem) => i.type === "code" || /\blab\b|لاب/i.test(`${g} ${i.title}`);
const FILTERS: Record<Filter, { label: string; ok: (g: string, i: PickItem) => boolean }> = {
  all: { label: "الكل", ok: () => true },
  video: { label: "مقاطع", ok: (_, i) => i.type === "video" },
  lab: { label: "لابات", ok: isLab },
  quiz: { label: "كويزات واختبارات", ok: (_, i) => i.type === "quiz" || i.type === "exam" },
  file: { label: "ملفات وشرح مكتوب", ok: (_, i) => ["pdf", "text", "html"].includes(i.type) },
};

const bankTitle = (ch: number) => `أسئلة Chapter ${ch}`;
/** نافذة تختار منها أي شي في المادة: بالبحث، أو بالنوع، أو مجلد كامل مرة وحدة */
export function TreePick({
  title,
  secs,
  on,
  start = "all",
  yes,
  split,
  onDone,
  onClose,
}: {
  title: string;
  secs: PickSec[];
  on: string[];
  start?: Filter;
  /** نص الزر حسب العدد */
  yes: (n: number) => string;
  /** يعرض عليه: خطوة وحدة تجمعهم أو كل واحد خطوة */
  split?: boolean;
  onDone: (ids: string[], each: boolean) => void;
  onClose: () => void;
}) {
  const [f, setF] = useState<Filter>(start),
    [q, setQ] = useState(""),
    [sel, setSel] = useState(on),
    [each, setEach] = useState(false);
  const t = q.trim().toLowerCase(),
    list = useMemo(
      () =>
        secs
          .map((s) => ({
            ...s,
            groups: s.groups
              .map((g) => ({
                ...g,
                items: g.items.filter(
                  (i) =>
                    FILTERS[f].ok(g.title, i) &&
                    (!t || `${s.title} ${g.title} ${i.title}`.toLowerCase().includes(t)),
                ),
              }))
              .filter((g) => g.items.length),
          }))
          .filter((s) => s.groups.length),
      [secs, f, t],
    ),
    set = new Set(sel);
  const flip = (ids: string[]) =>
    setSel(
      ids.every((i) => set.has(i)) ? sel.filter((i) => !ids.includes(i)) : [...new Set([...sel, ...ids])],
    );
  // ترتيب المادة نفسه، مو ترتيب الضغط
  const order = secs.flatMap((s) => s.groups.flatMap((g) => g.items.map((i) => i.id)));
  return (
    <Modal title={title} wide onClose={onClose}>
      <div className="tpk">
        <div className="search">
          <Ic n="search" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="ابحث باسم المقطع أو اللاب"
            aria-label="بحث في المادة"
            dir="auto"
          />
        </div>
        <div className="fchips" role="group" aria-label="النوع">
          {(Object.keys(FILTERS) as Filter[]).map((k) => (
            <button
              type="button"
              key={k}
              className={f === k ? "on" : ""}
              aria-pressed={f === k}
              onClick={() => setF(k)}
            >
              {FILTERS[k].label}
            </button>
          ))}
        </div>
        <div className="tpl">
          {list.map((s) => {
            const n = s.groups.reduce((a, g) => a + g.items.filter((i) => set.has(i.id)).length, 0);
            return (
              <details key={`${s.id}${t ? "q" : ""}`} open={!!t || undefined}>
                <summary>
                  <b>
                    <Bd>{s.title}</Bd>
                  </b>
                  {n > 0 && <span className="chip pri">{n}</span>}
                  <span className="chev">
                    <Ic n="chev" />
                  </span>
                </summary>
                {s.groups.map((g, k) => {
                  const ids = g.items.map((i) => i.id);
                  return (
                    <div className="tpg" key={k}>
                      <div className="row">
                        <span className="sm mut" style={{ flex: 1 }}>
                          <Bd>{g.title || "بدون مجلد"}</Bd>
                        </span>
                        {ids.length > 1 && (
                          <button type="button" className="btn s" onClick={() => flip(ids)}>
                            {ids.every((i) => set.has(i)) ? "شيل الكل" : "الكل"}
                          </button>
                        )}
                      </div>
                      {g.items.map((i) => (
                        <label className="chkrow" key={i.id}>
                          <input type="checkbox" checked={set.has(i.id)} onChange={() => flip([i.id])} />
                          <TypeIcon t={i.type} />
                          <span>
                            <Bd>{shortTitle(i.title)}</Bd>
                            {(i.sec > 0 || i.soon) && (
                              <small>
                                {[
                                  i.sec > 0 && minutesN(Math.max(1, Math.round(i.sec / 60))),
                                  i.soon && "ما نزل للحين",
                                ]
                                  .filter(Boolean)
                                  .join("، ")}
                              </small>
                            )}
                          </span>
                        </label>
                      ))}
                    </div>
                  );
                })}
              </details>
            );
          })}
          {!list.length && <p className="mut sm">ما لقينا شي بهذا الاسم أو النوع.</p>}
        </div>
        <div className="tpf">
          {split && sel.length > 1 && (
            <label className="chkrow">
              <input type="checkbox" checked={each} onChange={() => setEach(!each)} />
              كل واحد خطوة لحالها
            </label>
          )}
          <button
            type="button"
            className="btn pri big"
            data-dirty="1"
            disabled={!sel.length && !on.length}
            onClick={() =>
              onDone(
                order.filter((i) => set.has(i)),
                each,
              )
            }
          >
            {sel.length ? yes(sel.length) : on.length ? "شيل الكل" : "اختر من فوق"}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/** مفتاح ثابت للخطوة، فعلامات الطلاب تبقى حتى لو تغيّر عنوانها أو تكرر */
const fresh = (s: PlanStep): PlanStep => ({ ...s, k: crypto.randomUUID().slice(0, 8) });
/** «أضف للخطة»: كل الأنواع اللي تنحط، وبعد ما يختار النوع يحدد محتواه */
export function PlanAdd({
  secs,
  banks,
  onAdd,
}: {
  secs: PickSec[];
  /** التشابترز اللي لها أسئلة في البنك وعدد أسئلتها */
  banks: { ch: number; n: number }[];
  onAdd: (l: PlanStep[], open: boolean) => void;
}) {
  const [at, setAt] = useState<"" | "menu" | StepKind>(""),
    [chs, setChs] = useState<string[]>([]),
    [bk, setBk] = useState<NonNullable<PlanStep["bank"]>>({ ch: banks[0]?.ch ?? 1, n: 15, from: "all" });
  const chapters = secs.filter((s) => s.number !== null),
    all = new Map(
      secs.flatMap((s) => s.groups.flatMap((g) => g.items.map((i) => [i.id, { i, s }] as const))),
    );
  const done = (l: PlanStep[], open = false) => {
    onAdd(l.map(fresh), open);
    setAt("");
    setChs([]);
  };
  const pick = (k: StepKind) => {
    if (k === "review")
      return done(
        [
          {
            kind: k,
            title: "مراجعة",
            text: "- راجع أخطاءك في صفحة «أخطائي».\n- ارجع لملاحظاتك.",
            itemIds: [],
          },
        ],
        true,
      );
    if (k === "task") return done([{ kind: k, title: "", text: "", itemIds: [] }], true);
    if (k === "head") return done([{ kind: k, title: "اليوم الأول", text: "", itemIds: [] }], true);
    setAt(k);
  };
  /** عنوان يفهمه الطالب: عنصر واحد باسمه، وأكثر من واحد باسم التشابتر */
  const name = (k: StepKind, ids: string[]) => {
    const l = ids.map((x) => all.get(x)!);
    if (l.length === 1) return shortTitle(l[0].i.title);
    const s = new Set(l.map((x) => x.s.id)),
      w = k === "lab" ? "لاب" : k === "quiz" ? "كويزات" : "مقاطع مختارة";
    return s.size === 1 ? `${w}: ${l[0].s.title.split("|").at(-1)!.trim()}` : w;
  };
  const tree = at === "lessons" || at === "lab" || at === "quiz" ? at : null;
  return (
    <>
      <button type="button" className="btn pri" onClick={() => setAt("menu")}>
        <Ic n="plus" /> أضف للخطة
      </button>
      {at === "menu" && (
        <Modal title="وش تضيف؟" wide onClose={() => setAt("")}>
          <div className="kindg">
            {(Object.keys(STEP_KINDS) as StepKind[]).map((k) => (
              <button
                type="button"
                key={k}
                data-dirty={["review", "task", "head"].includes(k) ? "1" : undefined}
                disabled={(k === "bank" && !banks.length) || (k === "chapter" && !chapters.length)}
                onClick={() => pick(k)}
              >
                <span className="tic">
                  <Ic n={STEP_KINDS[k].icon as IconName} />
                </span>
                <span>
                  <b>{STEP_KINDS[k].label}</b>
                  <small>
                    {k === "bank" && !banks.length ? "ما فيه أسئلة في بنك هذه المادة" : STEP_KINDS[k].d}
                  </small>
                </span>
              </button>
            ))}
          </div>
        </Modal>
      )}
      {at === "chapter" && (
        <Modal title="أي تشابتر؟" onClose={() => setAt("")}>
          {chapters.map((s) => (
            <label className="chkrow" key={s.id}>
              <input
                type="checkbox"
                checked={chs.includes(s.id)}
                onChange={() => setChs(chs.includes(s.id) ? chs.filter((x) => x !== s.id) : [...chs, s.id])}
              />
              <span>
                <Bd>{s.title}</Bd>
              </span>
            </label>
          ))}
          <button
            type="button"
            className="btn pri big"
            data-dirty="1"
            disabled={!chs.length}
            style={{ marginTop: 14 }}
            onClick={() =>
              done(
                chapters
                  .filter((s) => chs.includes(s.id))
                  .map((s) => ({ kind: "chapter", title: s.title, text: "", itemIds: [] })),
              )
            }
          >
            {chs.length > 1 ? `أضف ${count(chs.length, "تشابتر", "تشابترين", "تشابترز", "تشابتر")}` : "أضفه"}
          </button>
        </Modal>
      )}
      {at === "bank" && (
        <Modal title="أسئلة من البنك" onClose={() => setAt("")}>
          <BankPick banks={banks} v={bk} set={setBk} />
          <button
            type="button"
            className="btn pri big"
            data-dirty="1"
            style={{ marginTop: 14 }}
            onClick={() => done([{ kind: "bank", title: bankTitle(bk.ch), text: "", itemIds: [], bank: bk }])}
          >
            أضفها
          </button>
        </Modal>
      )}
      {tree && (
        <TreePick
          title={STEP_KINDS[tree].label}
          secs={secs}
          on={[]}
          start={tree === "lessons" ? "video" : tree}
          split
          yes={(n) => `أضف ${n === 2 ? "عنصرين" : elements(n)}`}
          onClose={() => setAt("")}
          onDone={(ids, each) =>
            done(
              each
                ? ids.map((x) => ({ kind: tree, title: name(tree, [x]), text: "", itemIds: [x] }))
                : [{ kind: tree, title: name(tree, ids), text: "", itemIds: ids }],
            )
          }
        />
      )}
    </>
  );
}
export function BankPick({
  banks,
  v,
  set,
}: {
  banks: { ch: number; n: number }[];
  v: NonNullable<PlanStep["bank"]>;
  set: (v: NonNullable<PlanStep["bank"]>) => void;
}) {
  const max = Math.min(100, banks.find((b) => b.ch === v.ch)?.n ?? 100);
  return (
    <div className="form">
      <label>
        التشابتر
        <select value={v.ch} onChange={(e) => set({ ...v, ch: +e.target.value })}>
          {banks.map((b) => (
            <option key={b.ch} value={b.ch}>
              {`Chapter ${b.ch} (${b.n})`}
            </option>
          ))}
        </select>
      </label>
      <label>
        من وين
        <select value={v.from} onChange={(e) => set({ ...v, from: e.target.value as typeof v.from })}>
          <option value="all">كل أسئلة التشابتر</option>
          <option value="top">المهم جدًا بس</option>
          <option value="final">أسئلة الفاينل بس</option>
        </select>
      </label>
      <label>
        كم سؤال؟
        <input
          type="number"
          inputMode="numeric"
          min={1}
          max={max}
          value={v.n || ""}
          onChange={(e) => set({ ...v, n: Math.min(max, Math.max(0, +e.target.value || 0)) })}
          onBlur={() => v.n < 1 && set({ ...v, n: 1 })}
        />
      </label>
    </div>
  );
}

/** قوالب تبدأ منها خطة جديدة. تتعبى من دروس المادة نفسها وتعدلها بعدين */
export const TEMPLATES = {
  blank: { label: "فاضية", d: "تضيف اللي تبي خطوة خطوة" },
  chapters: { label: "تشابتر تشابتر", d: "كل تشابتر خطوة، وآخرها مراجعة" },
  days: { label: "يوم لكل تشابتر", d: "مقاطعه، ثم لابه، ثم كويزه" },
  night: { label: "ليلة الاختبار", d: "أسئلة البنك المهمة لكل تشابتر ثم مراجعة" },
} as const;
export type Tpl = keyof typeof TEMPLATES;
export const fromTemplate = (t: Tpl, secs: PickSec[], banks: { ch: number; n: number }[]) =>
  build(t, secs, banks).slice(0, 60).map(fresh);
function build(t: Tpl, secs: PickSec[], banks: { ch: number; n: number }[]): PlanStep[] {
  const chs = secs.filter((s) => s.number !== null),
    s = (x: Partial<PlanStep> & { title: string; kind: StepKind }): PlanStep => ({
      text: "",
      itemIds: [],
      ...x,
    }),
    end = s({
      kind: "review",
      title: "مراجعة",
      text: "- راجع أخطاءك في صفحة «أخطائي».\n- ارجع لملاحظاتك.",
    });
  if (t === "chapters") return [...chs.map((c) => s({ kind: "chapter", title: c.title })), end];
  if (t === "night")
    return [
      ...banks.map((b) =>
        s({
          kind: "bank",
          title: bankTitle(b.ch),
          bank: { ch: b.ch, n: Math.min(10, b.n), from: "all" as const },
        }),
      ),
      end,
    ];
  if (t === "days")
    return [
      ...chs.flatMap((c, k) => {
        const ids = (f: Filter, not: Filter[] = []) =>
            c.groups.flatMap((g) =>
              g.items
                .filter((i) => FILTERS[f].ok(g.title, i) && !not.some((x) => FILTERS[x].ok(g.title, i)))
                .map((i) => i.id),
            ),
          nm = c.title.split("|").at(-1)!.trim(),
          v = ids("video", ["lab"]),
          l = ids("lab", ["quiz"]),
          q = ids("quiz");
        const steps = [
          v.length && s({ kind: "lessons", title: `شرح ${nm}`, itemIds: v.slice(0, 60) }),
          l.length && s({ kind: "lab", title: `لاب ${nm}`, itemIds: l.slice(0, 60) }),
          q.length && s({ kind: "quiz", title: `كويز ${nm}`, itemIds: q.slice(0, 60) }),
        ].filter((x) => !!x);
        return steps.length ? [s({ kind: "head", title: `اليوم ${k + 1}: ${c.title}` }), ...steps] : [];
      }),
      s({ kind: "head", title: "آخر يوم" }),
      end,
    ];
  return [];
}
