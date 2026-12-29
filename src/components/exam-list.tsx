import Link from "next/link";
import { examSize, type BankExam } from "@/lib/bank";
import type { Item } from "@/lib/content";
import { duration, fdateS, questionsN } from "@/lib/fmt";
import { canOpen, type View } from "./course";
import { KeepExams } from "./parts";
import { FileButton } from "./pdf";
import { BadgeChip, Bd, Ic, TypeIcon } from "./ui";

/** اختبار في القائمة: حزمة (ورقة وفيديوهات)، أو حل تفاعلي، أو الاثنين مع بعض */
export type ExamRow = {
  key: string;
  kind: string;
  title: string;
  sub: string[];
  i?: Item;
  e?: { minutes: number | null; q: string | null; a: string | null };
  /** الحل التفاعلي وأفضل نتيجة للطالب فيه */
  x?: BankExam;
  best?: number;
};
/** اسم الاختبار بدون نوعه، لأن النوع مكتوب فوقه: «Midterm | اختبار تجريبي 1» تصير «اختبار تجريبي 1» */
export const examName = (t: string) => (t.includes("|") ? t.slice(t.lastIndexOf("|") + 1).trim() : t);

export function ExamList({
  groups,
  v,
  slug,
  tab,
  open: all,
}: {
  groups: { k: string; l: ExamRow[] }[];
  v: View;
  slug: string;
  tab: string;
  open: (k: string) => boolean;
}) {
  return (
    <div className="stackg" style={{ gap: 12 }} id={`secs-ex-${tab}`}>
      {groups.map((g) => (
        <details
          className="card pexl pexg"
          key={g.k}
          id={`xg-${tab}-${g.k.replace(/\W+/g, "-")}`}
          open={all(g.k)}
        >
          <summary>
            <TypeIcon t="exam" />
            <b className="sp">
              <Bd>{g.k}</Bd>
            </b>
            <span className="chip">{g.l.length}</span>
            <span className="chev">
              <Ic n="chev" />
            </span>
          </summary>
          {g.l.map((r) => (
            <Row key={r.key} r={r} v={v} slug={slug} />
          ))}
        </details>
      ))}
      <KeepExams id={`secs-ex-${tab}`} />
    </div>
  );
}
function Row({ r, v, slug }: { r: ExamRow; v: View; slug: string }) {
  const { i, e, x } = r,
    // «قريبًا» يعني الورقة والفيديوهات ما نزلت، والحل التفاعلي له حالته
    down = !!i && !i.soon && !!e,
    open = !!i && canOpen(i, v),
    solve = !!x && (v.own || x.isFree),
    stuff = down && (!!e.q || !!e.a || i.videoCount > 0),
    has = !!x || stuff,
    free = !v.own && ((stuff && i.isFree) || !!x?.isFree);
  const line = (
    <>
      <span className="sp">
        <b>
          <Bd>{r.title}</Bd>
        </b>
        {r.sub.length > 0 && (
          <small>
            {r.sub.map((s, k) => (
              <span key={k}>
                {k > 0 && "، "}
                <Bd>{s}</Bd>
              </span>
            ))}
          </small>
        )}
      </span>
      {i && <BadgeChip b={i.badge} />}
      {r.best !== undefined && <span className="chip ok">أفضل نتيجة {Math.round(r.best * 100)}%</span>}
      {free && <span className="chip ok">مجاني</span>}
      {!has ? (
        <span className="chip warn">قريبًا{i?.publishOn && ` · ${fdateS(i.publishOn)}`}</span>
      ) : (
        !open && !solve && <Ic n="lock" c="lockico" />
      )}
    </>
  );
  if (!has)
    return (
      <div className="pex off">
        <div className="pexh">{line}</div>
      </div>
    );
  const go = (href: string, icon: "quiz" | "video" | "exam", t: string, s: string, ok: boolean) => (
    <Link className="file" href={href} style={{ color: "var(--ink)" }}>
      <TypeIcon t={icon} />
      <span style={{ flex: 1 }}>
        {t}
        <span className="xs mut" style={{ display: "block" }}>
          {s}
        </span>
      </span>
      <Ic n={ok ? "next" : "lock"} c={ok ? "" : "lockico"} />
    </Link>
  );
  return (
    <details className="pex" id={`x-${r.key}`}>
      <summary className="pexh">
        {line}
        <span className="chev">
          <Ic n="chev" />
        </span>
      </summary>
      <div className="pexb">
        {down && e.q && <FileButton itemId={i.id} mediaId={e.q} label="ورقة الأسئلة" sub="PDF" open={open} />}
        {stuff &&
          !!e.minutes &&
          go(
            `/lesson/${i.id}`,
            "exam",
            "حلها على ورق بمؤقت",
            `${e.minutes} دقيقة، والحل يطلع لك بعد ما تخلص`,
            open,
          )}
        {down && !e.minutes && e.a && (
          <FileButton itemId={i.id} mediaId={e.a} label="نموذج الإجابة" sub="PDF" open={open} />
        )}
        {down &&
          !e.minutes &&
          i.videoCount > 0 &&
          go(
            `/lesson/${i.id}`,
            "video",
            "فيديوهات الحل",
            `${i.videoCount} · ${duration(i.durationSec)}`,
            open,
          )}
        {x &&
          go(
            `/exams/${slug}/start?exam=${x.id}`,
            "quiz",
            "حل تفاعلي",
            `${questionsN(examSize(x).n)}، ويطلع لك التصحيح والتوضيح على طول`,
            solve,
          )}
        {i && !down && <p className="xs mut pexs">ورقة الاختبار وفيديوهات حله تنزل قريبًا.</p>}
      </div>
    </details>
  );
}
