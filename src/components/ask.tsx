"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { clock } from "@/lib/fmt";
import { splitTitle } from "@/lib/labels";
import { call, toast } from "./client";
import { playerNow, seekTo } from "./player";
import { Bd, Ic } from "./ui";

/** سؤال عن الدرس: ينحفظ عند المدرس، ويفتح واتساب برسالة جاهزة فيها مكان السؤال */
export function AskBox({
  itemId,
  course,
  section,
  lesson,
  video,
  whatsapp,
}: {
  itemId: string;
  course: string;
  section: string;
  lesson: string;
  video: boolean;
  whatsapp: string;
}) {
  const [text, setText] = useState(""),
    [sec, setSec] = useState<number | null>(null),
    [now, setNow] = useState(0),
    [busy, setBusy] = useState(false),
    [sent, setSent] = useState(false);
  useEffect(() => {
    if (!video) return;
    const f = () => setNow(Math.floor(playerNow()));
    f();
    window.addEventListener("player-time", f);
    return () => window.removeEventListener("player-time", f);
  }, [video]);
  // الدقيقة تنحفظ لحظة ما يبدأ يكتب، حتى لو كمل الفيديو
  const type = (v: string) => {
    if (video && !text && v) setSec(now);
    if (!v) setSec(null);
    setText(v);
  };
  const at = video ? (sec ?? now) : null,
    q = text.trim();
  const send = async () => {
    if (q.length < 3) return toast("اكتب سؤالك أول", true);
    // رسالة قصيرة: المادة والدقيقة، ثم الدرس، ثم السؤال. الرابط موجود مع السؤال في لوحة التحكم
    const ch = splitTitle(section).chapter,
      msg = [
        `سؤال في ${course}${at === null ? "" : `، الدقيقة ${clock(at)}`}`,
        `${ch && !/chapter/i.test(lesson) ? `${ch} · ` : ""}${lesson}`,
        "",
        q,
      ].join("\n");
    // نفتح واتساب مع الضغطة نفسها، وإلا المتصفح يمنع النافذة
    if (whatsapp)
      window.open(`https://wa.me/${whatsapp}?text=${encodeURIComponent(msg)}`, "_blank", "noopener");
    setBusy(true);
    try {
      await call("ask", { itemId, sec: at, body: q }, true);
      setSent(true);
      toast("وصل سؤالك للمدرّس");
      setText("");
      setSec(null);
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className="card form"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <h2 className="h3" style={{ margin: 0 }}>
        عندك سؤال على هذا الدرس؟
      </h2>
      <textarea
        value={text}
        onChange={(e) => type(e.target.value)}
        rows={3}
        maxLength={1500}
        placeholder="اكتب سؤالك هنا…"
        aria-label="سؤالك"
        dir="auto"
      />
      <div className="row">
        {at !== null && (
          <span className="chip">
            <Ic n="clock" /> الدقيقة{" "}
            <bdi className="mono" dir="ltr">
              {clock(at)}
            </bdi>
          </span>
        )}
        <span className="sp" />
        <button className={`btn pri ${busy ? "busy" : ""}`}>{whatsapp && <Ic n="wa" />} إرسال</button>
      </div>
      {sent && !text && (
        <div className="alert ok sm" role="status">
          <Ic n="check" />
          <span style={{ flex: 1 }}>وصل سؤالك، ويوصلك إشعار إذا رد عليك المدرّس.</span>
          <Link className="btn s" href="/questions">
            أسئلتي
          </Link>
        </div>
      )}
      {whatsapp && (
        <p className="xs mut" style={{ margin: 0 }}>
          ينفتح الواتساب برسالة جاهزة فيها سؤالك ومكانه، وينحفظ السؤال في «أسئلتي».
        </p>
      )}
    </form>
  );
}
export function LessonFaq({
  list,
}: {
  list: { id: string; sec: number | null; body: string; answer: string }[];
}) {
  if (!list.length) return null;
  return (
    <details className="card lfaq">
      <summary>
        <b>أسئلة متكررة على هذا الدرس</b>
        <span className="chip">{list.length}</span>
        <span className="sp" />
        <span className="chev">
          <Ic n="chev" />
        </span>
      </summary>
      {list.map((q) => (
        <article key={q.id}>
          <div className="row" style={{ flexWrap: "nowrap", alignItems: "flex-start" }}>
            <b style={{ flex: 1, whiteSpace: "pre-wrap" }}>
              <Bd>{q.body}</Bd>
            </b>
            {q.sec !== null && (
              <button
                type="button"
                className="nt"
                onClick={() => seekTo(q.sec!)}
                aria-label={`افتح عند ${clock(q.sec)}`}
              >
                <bdi className="mono" dir="ltr">
                  {clock(q.sec)}
                </bdi>
              </button>
            )}
          </div>
          <p style={{ whiteSpace: "pre-wrap", margin: "6px 0 0" }}>
            <Bd>{q.answer}</Bd>
          </p>
        </article>
      ))}
    </details>
  );
}
