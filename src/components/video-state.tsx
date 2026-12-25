import Link from "next/link";
import { Ic } from "./ui";

/** ليش ما اشتغل الفيديو، ووش يسوي الطالب. status: رد الخادم (0 = ما فيه إنترنت) */
export function VideoState({
  status,
  message,
  onRetry,
}: {
  status: number;
  message: string;
  onRetry?: () => void;
}) {
  const [t, d] =
    status === 401
      ? ["انتهت جلستك", "سجّل دخولك وارجع لنفس الدرس."]
      : status === 403
        ? ["الفيديو للمشتركين", "اشتراكك ما يغطي هذا الدرس."]
        : status === 410
          ? ["انتهت صلاحية رابط الفيديو", "نجهز لك رابطًا جديدًا."]
          : status === 429
            ? ["فتحت فيديوهات كثيرة بسرعة", "انتظر دقيقة وحاول مرة ثانية."]
            : status === 0
              ? ["ما فيه اتصال بالإنترنت", "تأكد من الشبكة وحاول مرة ثانية."]
              : ["ما اشتغل الفيديو", message];
  return (
    <div className="msg" dir="rtl" role="alert">
      <Ic
        n={status === 403 || status === 401 ? "lock" : status === 429 || status === 410 ? "clock" : "video"}
      />
      <b>{t}</b>
      <p style={{ margin: 0 }}>{d}</p>
      <div className="row" style={{ justifyContent: "center" }}>
        {status === 401 ? (
          <Link className="btn pri" href="/login">
            تسجيل الدخول
          </Link>
        ) : status === 403 ? (
          <Link className="btn pri" href="/#courses">
            شوف المواد
          </Link>
        ) : (
          <button type="button" className="btn" onClick={onRetry}>
            حاول مرة ثانية
          </button>
        )}
      </div>
    </div>
  );
}
