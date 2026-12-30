import Link from "next/link";
import { ago, clock } from "@/lib/fmt";
import { shortTitle } from "@/lib/labels";
import { Rich } from "./qx";
import { Bd, Ic } from "./ui";

export type MyQ = {
  id: string;
  body: string;
  answer: string;
  status: "new" | "published" | "archived";
  sec: number | null;
  at: string;
  itemId: string;
  title: string;
  course: string;
};
/** وين وصل السؤال. الجواب اللي ما انتشر ولا انتقل للأرشيف مسودة عند المدرّس، فما نعرضه */
export const askState = (q: { answer: string; status: string }) =>
  (q.status === "new" ? "wait" : q.answer.trim() ? "done" : "closed") as "wait" | "done" | "closed";
const CHIP = {
  wait: ["warn", "clock", "ينتظر الجواب"],
  done: ["ok", "check", "وصل الجواب"],
  closed: ["", "check", "انقفل"],
} as const;

/** النص الطويل يبين أوله، والباقي بضغطة */
const Long = ({ children: t, cls = "" }: { children: string; cls?: string }) =>
  t.length <= 420 ? (
    <p className={cls}>
      <Rich>{t}</Rich>
    </p>
  ) : (
    <details className="long">
      <summary>
        <span className={cls}>
          <Rich>{`${t.slice(0, 260).trimEnd()}…`}</Rich>
        </span>
        <u>اقرأ الباقي</u>
      </summary>
      <p className={cls}>
        <Rich>{t}</Rich>
      </p>
    </details>
  );
export function QuestionCard({ q }: { q: MyQ }) {
  const s = askState(q),
    [c, i, l] = CHIP[s];
  return (
    <article className="card myq" id={`q-${q.id}`}>
      <div className="row xs mut">
        <span className={`chip ${c}`}>
          <Ic n={i} /> {l}
        </span>
        <Link href={`/lesson/${q.itemId}${q.sec ? `?t=${q.sec}` : ""}`}>
          <Bd>{q.course}</Bd> · <Bd>{shortTitle(q.title)}</Bd>
        </Link>
        {q.sec !== null && (
          <span className="chip">
            <Ic n="clock" />{" "}
            <bdi className="mono" dir="ltr">
              {clock(q.sec)}
            </bdi>
          </span>
        )}
        <span className="sp" />
        <span suppressHydrationWarning>{ago(q.at)}</span>
      </div>
      <Long cls="myq-q">{q.body}</Long>
      {s === "done" && (
        <div className="myq-a">
          <b>جواب المدرّس</b>
          <Long>{q.answer}</Long>
        </div>
      )}
      {s === "wait" && (
        <p className="sm mut" style={{ margin: 0 }}>
          وصل للمدرّس. يوصلك إشعار إذا رد عليك.
        </p>
      )}
      {s === "closed" && (
        <p className="sm mut" style={{ margin: 0 }}>
          قفل المدرّس السؤال بدون جواب مكتوب هنا. إذا جاوبك في مكان ثاني فهو نفسه، وإذا لا أرسله مرة ثانية من
          صفحة الدرس.
        </p>
      )}
    </article>
  );
}
