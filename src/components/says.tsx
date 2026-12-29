import { Bd } from "./ui";

/** آراء الطلاب: شريط يمشي من اليمين لليسار ويعيد نفسه. يوقف إذا حط يده عليه، ومع تقليل الحركة يصير تمرير عادي */
export function Says({ list, title }: { list: string[]; title: string }) {
  // نكرر الآراء القليلة لين تغطي أعرض شاشة، والنصف الثاني نسخة مطابقة عشان الإعادة ما تبان
  const half = Array.from({ length: Math.max(1, Math.ceil(8 / list.length)) }, () => list).flat();
  return (
    <section className="says" aria-label="آراء الطلاب">
      <div className="wrap row">
        <h2>{title}</h2>
      </div>
      <div className="mq" dir="ltr" tabIndex={0}>
        <div className="mqt" style={{ animationDuration: `${half.length * 7}s` }}>
          {[...half, ...half].map((t, k) => (
            <blockquote key={k} dir="rtl" aria-hidden={k >= list.length || undefined}>
              <Bd>{t}</Bd>
            </blockquote>
          ))}
        </div>
      </div>
    </section>
  );
}
