import Link from "next/link";
import type { SecPlan, Section, Tree } from "@/lib/content";
import { percent } from "@/lib/content";
import { questionsN } from "@/lib/fmt";
import { SectionBody, type View } from "./course";
import type { Piece } from "@/lib/offline-key";
import { SaveSection } from "./offline";
import type { IconName } from "./icons";
import { KeepOpen, Parts } from "./parts";
import { Bar, Bd, Empty, Ic } from "./ui";

/** أسئلة البنك لكل تشابتر: عددها، وهل هي مفتوحة له */
export type BankAt = Record<number, { n: number; open: boolean }>;
type Q = { t: Tree; v: View; plans: SecPlan[]; bank?: BankAt; slug: string; saves?: Map<string, Piece[]> };
const Sec = ({
  s,
  v,
  plans,
  all,
  open,
  bank,
  slug,
  saves,
}: { s: Section; all?: boolean; open?: boolean } & Omit<Q, "t">) => {
  const p = percent(s.items, v.done),
    free = s.items.filter((i) => i.isFree && i.live).length;
  const sub = v.own || !free ? "" : free === s.items.length ? "مجاني للجميع" : "فيه دروس مجانية",
    ask = s.kind === "chapter" && s.number !== null ? bank?.[s.number] : undefined,
    plan = all ? undefined : plans.find((x) => x.sectionId === s.id);
  return (
    <details id={`s-${s.id}`} className="sec" open={all || open}>
      <summary className="sech">
        <span className="secn" aria-hidden="true">
          {s.kind === "chapter" ? (
            s.number
          ) : (
            <Ic
              n={
                s.kind === "exams"
                  ? "exam"
                  : s.kind === "start"
                    ? "play"
                    : s.kind === "end"
                      ? "check"
                      : "layers"
              }
            />
          )}
        </span>
        <span style={{ flex: 1 }}>
          <b>
            <Bd>{s.title}</Bd>
          </b>
          {sub && (
            <span className="xs mut" style={{ display: "block" }}>
              {sub}
            </span>
          )}
          {v.student && (s.kind === "chapter" || s.kind === "exams") && s.items.length > 0 && (
            <span className="cprog">
              <Bar p={p} />
              {p}%
            </span>
          )}
        </span>
        {v.student && p === 100 && <Ic n="check" c="donec" />}
        <span className="chev">
          <Ic n="chev" />
        </span>
      </summary>
      <div className="secb">
        {plan && (
          <Link className="planl" href={`/plan/${plan.id}`}>
            <Ic n="list" />
            <span>
              <b>
                <Bd>{plan.title}</Bd>
              </b>
              <small>وش تذاكر وبأي ترتيب</small>
            </span>
            <Ic n={v.own ? "next" : "lock"} />
          </Link>
        )}
        {!all && (saves?.get(s.id)?.length ?? 0) > 1 && (
          <SaveSection list={saves!.get(s.id)!} name={s.title} />
        )}
        <SectionBody s={s} v={v} forceOpen={all} />
        {!all && ask && (
          <Link className="planl" href={`/exams/${slug}/start?ch=${s.number}`} prefetch={false}>
            <Ic n="exam" />
            <span>
              <b>
                تدرّب على أسئلة <bdi dir="ltr">Chapter {s.number}</bdi>
              </b>
              <small>{questionsN(ask.n)} من الاختبارات السابقة، بتصحيح وتوضيح</small>
            </span>
            <Ic n={ask.open ? "next" : "lock"} />
          </Link>
        )}
      </div>
    </details>
  );
};
/** أقسام المادة: كل عنوان (التشابترز، الاختبارات، إضافي) زر لحاله، وما قبله يبقى فوق */
export function SectionList({
  t,
  v,
  q,
  plans,
  slug,
  bank,
  saves,
  part = 0,
  open,
}: Q & { q: string; part?: number; open?: string }) {
  if (q) {
    const k = q.toLowerCase(),
      hit = (i: { title: string; tags: string[] }) =>
        `${i.title} ${i.tags.join(" ")}`.toLowerCase().includes(k);
    const l = t.sections
      .map((s) => ({
        ...s,
        loose: s.loose.filter(hit),
        folders: s.folders.map((f) => ({ ...f, items: f.items.filter(hit) })),
        dividers: [],
        items: s.items.filter(hit),
      }))
      .filter((s) => s.items.length);
    return l.length ? (
      <div>
        {l.map((s) => (
          <Sec key={s.id} s={s} v={v} plans={plans} slug={slug} all />
        ))}
      </div>
    ) : (
      <Empty>ما لقينا «{q}» في المادة. جرّب كلمة ثانية.</Empty>
    );
  }
  const top: Section[] = [],
    groups: { title: string; secs: Section[] }[] = [];
  for (const s of t.sections)
    if (s.kind === "end") continue;
    else if (s.kind === "head") groups.push({ title: s.title, secs: [] });
    else (groups.at(-1)?.secs ?? top).push(s);
  // «نهاية المادة» لها مكان واحد: آخر تبويب فيه محتوى غير الاختبارات («إضافي»، وإذا ما فيه فالتشابترز)
  const home =
    groups.filter((g) => g.secs.length && !g.secs.some((s) => s.kind === "exams")).at(-1)?.secs ?? top;
  home.push(...t.sections.filter((s) => s.kind === "end"));
  const parts = groups.filter((g) => g.secs.length),
    sec = (s: Section) => (
      <Sec key={s.id} s={s} v={v} plans={plans} bank={bank} saves={saves} slug={slug} open={s.id === open} />
    );
  const icon = (g: Section[]): IconName =>
    g.some((s) => s.kind === "chapter") ? "layers" : g.some((s) => s.kind === "exams") ? "exam" : "folder";
  const body = (g: Section[]) => (
    <>
      {g.map(sec)}
      {g.some((s) => s.kind === "exams") && (
        <Link className="card banklink" href={`/exams/${slug}?t=past`}>
          <Ic n="search" />
          <span>
            <b>تدور اختبار معيّن؟</b>
            <small>بنك الاختبارات يجمعها كلها، وتصفّيها بالفصل والدكتور والتشابتر.</small>
          </span>
          <Ic n="next" />
        </Link>
      )}
    </>
  );
  return (
    <div id="secs">
      {top.map(sec)}
      {parts.length > 1 ? (
        <Parts
          start={Math.max(
            0,
            open ? parts.findIndex((g) => g.secs.some((s) => s.id === open)) : part < parts.length ? part : 0,
          )}
          list={parts.map((g) => ({ label: g.title, icon: <Ic n={icon(g.secs)} />, body: body(g.secs) }))}
        />
      ) : (
        parts[0] && body(parts[0].secs)
      )}
      {!top.length && !parts.length && <Empty>ما نزل محتوى لهذه المادة للحين.</Empty>}
      <KeepOpen />
    </div>
  );
}
