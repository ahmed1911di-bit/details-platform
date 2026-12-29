import { TabLinks } from "./tabs";
import Link from "next/link";
import type { ReactNode } from "react";
import { BADGES, type Badge, splitTitle } from "@/lib/labels";
import { ICONS, type IconName } from "./icons";
import { LOGO } from "./logo-svg";

export const Ic = ({ n, c = "" }: { n: IconName; c?: string }) => (
  <svg
    className={`i ${c}`}
    viewBox="0 0 24 24"
    aria-hidden="true"
    dangerouslySetInnerHTML={{ __html: ICONS[n] }}
  />
);
export const Logo = ({ sm }: { sm?: boolean }) => (
  <span className={`logo ${sm ? "sm" : ""}`} dangerouslySetInnerHTML={{ __html: LOGO }} />
);

export const TYPE_LABEL = {
  video: "فيديو",
  pdf: "ملف PDF",
  text: "شرح نصي",
  quiz: "اختبار قصير",
  exam: "حزمة اختبار سابق",
  code: "حل Java",
  survey: "استبيان",
  html: "صفحة تفاعلية",
} as const;
export type ItemKind = keyof typeof TYPE_LABEL;
export const BadgeChip = ({ b }: { b: Badge | null }) =>
  b && BADGES[b] ? <span className={`chip ${BADGES[b].cls}`}>{BADGES[b].label}</span> : null;
export const TypeIcon = ({ t }: { t: ItemKind }) => (
  <span className={`tic t-${t}`}>
    <Ic n={t} />
  </span>
);

/** يعزل النص الإنجليزي والأرقام داخل العربي عشان ما تنقلب الأقواس: Chapter 7 (Part 3) | Processing Arrays */
function bdParts(text: string): string[] {
  // ما نحط ^ داخل النمط: محرك الآيفون يطلع نتيجة غير السيرفر، والصفحة تنرسم مرتين
  const all = text,
    num = /^\d+- (?=[A-Za-z@])/.exec(all)?.[0] ?? ""; // «2- Loops» رقمها يسار العنوان الإنجليزي
  const parts = all
    .slice(num.length)
    .split(/([A-Za-z@][A-Za-z0-9 .()|&,:+\-#'_/<>=]*[A-Za-z0-9)>]|[A-Za-z])/);
  if (num) {
    if (parts.length > 1 && !parts[0]) parts[1] = num + parts[1];
    else parts[0] = num + parts[0];
  }
  // قوس الإغلاق اللي انفتح برا النص الإنجليزي يرجع للعربي: «شروحات إضافية (Tutorials)»
  for (let i = 1; i < parts.length; i += 2)
    while (parts[i].endsWith(")") && parts[i].split(")").length > parts[i].split("(").length) {
      parts[i] = parts[i].slice(0, -1);
      parts[i + 1] = ")" + parts[i + 1];
    }
  return parts;
}
const allLatin = (p: string[]) => p.length === 3 && !p[0] && !p[2];
export function Bd({ children }: { children: string | null | undefined }) {
  const parts = bdParts(String(children ?? ""));
  if (allLatin(parts))
    return (
      <bdi dir="ltr" className="bl">
        {parts[1]}
      </bdi>
    );
  return (
    <>
      {parts.map((p, i) =>
        i % 2 ? (
          <bdi dir="ltr" key={i}>
            {p}
          </bdi>
        ) : (
          p
        ),
      )}
    </>
  );
}
const escHtml = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
/** نفس Bd كنص HTML، للقوائم الطويلة */
export function bdHtml(text: string) {
  const p = bdParts(text);
  return allLatin(p)
    ? `<bdi dir="ltr" class="bl">${escHtml(p[1])}</bdi>`
    : p.map((x, i) => (i % 2 ? `<bdi dir="ltr">${escHtml(x)}</bdi>` : escHtml(x))).join("");
}
export const icHtml = (n: IconName, c = "") =>
  `<svg class="i ${c}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;
export const Clock = ({ children }: { children: string }) => (
  <bdi dir="ltr" className="mono">
    {children}
  </bdi>
);
export const Bar = ({ p, label = "نسبة الإنجاز" }: { p: number; label?: string }) => (
  <span
    className="prog"
    role="progressbar"
    aria-valuenow={p}
    aria-valuemin={0}
    aria-valuemax={100}
    aria-label={label}
  >
    <i style={{ width: `${p}%` }} />
  </span>
);
export const Ring = ({ p, tone = "", children }: { p: number; tone?: string; children?: ReactNode }) => (
  <span className={`ring ${tone}`} style={{ ["--p" as string]: p }}>
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="28.5" />
      {p > 0 && (
        <circle
          className="on"
          cx="32"
          cy="32"
          r="28.5"
          pathLength="100"
          strokeDasharray={`${Math.min(100, p)} 100`}
        />
      )}
    </svg>
    <b>{children ?? `${p}%`}</b>
  </span>
);
export const Empty = ({ children }: { children: ReactNode }) => <div className="empty card">{children}</div>;
export const Lock = ({
  icon = "lock",
  title,
  children,
}: {
  icon?: IconName;
  title: string;
  children?: ReactNode;
}) => (
  <section className="band">
    <div className="wrap" style={{ maxWidth: 620 }}>
      <div className="card lockpage">
        <span className="tic">
          <Ic n={icon} />
        </span>
        <h1 style={{ fontSize: 26 }}>{title}</h1>
        {children}
      </div>
    </div>
  </section>
);
export const NeedLogin = ({ next }: { next: string }) => (
  <Lock icon="user" title="سجّل دخولك أولًا">
    <p className="mut">هذه الصفحة للطلاب المسجلين.</p>
    <Link className="btn pri big" href={`/login?next=${encodeURIComponent(next)}`}>
      تسجيل / دخول
    </Link>
  </Lock>
);
export const CourseTabs = ({
  list,
  cur,
  base,
}: {
  list: { slug: string; name: string }[];
  cur: string;
  base: string;
}) =>
  list.some((c) => c.slug !== cur) && (
    <TabLinks list={list.map((c) => ({ href: `${base}/${c.slug}`, label: c.name, on: c.slug === cur }))} />
  );

/** نص طويل: السطر اللي يبدأ بـ ## عنوان، والباقي فقرات بأسطرها */
export const Sections = ({ children }: { children: string }) => (
  <div className="doc">
    {children.split(/\n(?=## )/).map((b, i) => {
      const m = /^## ([^\n]*)\n?([\s\S]*)$/.exec(b);
      return (
        <section key={i}>
          {m && (
            <h2>
              <Bd>{m[1]}</Bd>
            </h2>
          )}
          <p>
            <Bd>{(m ? m[2] : b).trim()}</Bd>
          </p>
        </section>
      );
    })}
  </div>
);

/** عنوان درس برا مكانه (خطة، إكمال من حيث وقفت): العنوان ثم التشابتر بخط أخف */
export const LessonName = ({ children }: { children: string }) => {
  const t = splitTitle(children);
  return (
    <>
      <Bd>{t.title}</Bd>
      {t.chapter && (
        <small className="mut inch">
          <bdi>{t.chapter}</bdi>
        </small>
      )}
    </>
  );
};
