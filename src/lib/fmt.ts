const TZ = "Asia/Riyadh";
const AR = "ar-SA-u-ca-gregory-nu-latn";
type D = string | Date;
const toDate = (d: D) => (typeof d === "string" ? new Date(d.length === 10 ? d + "T12:00:00+03:00" : d) : d);

/** تاريخ اليوم بتوقيت الرياض YYYY-MM-DD */
export const dayOf = (d: Date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
export const today = () => dayOf(new Date());
export const addDays = (day: string, n: number) => dayOf(new Date(toDate(day).getTime() + n * 864e5));
export const daysUntil = (day: string) =>
  Math.round((toDate(day).getTime() - toDate(today()).getTime()) / 864e5);

export const fdate = (d: D) =>
  toDate(d).toLocaleDateString(AR, { day: "numeric", month: "long", year: "numeric", timeZone: TZ });
export const fdateS = (d: D) =>
  toDate(d).toLocaleDateString(AR, { day: "numeric", month: "short", timeZone: TZ });
export const fdatetime = (d: D) =>
  toDate(d).toLocaleString(AR, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: TZ,
  });

export function ago(d: D) {
  const m = Math.floor((Date.now() - toDate(d).getTime()) / 6e4);
  if (m < 2) return "الآن";
  if (m < 60) return `قبل ${count(m, "دقيقة", "دقيقتين", "دقائق", "دقيقة")}`;
  if (m < 1440) return `قبل ${count(Math.floor(m / 60), "ساعة", "ساعتين", "ساعات", "ساعة")}`;
  const n = Math.floor(m / 1440);
  return n < 30 ? `قبل ${count(n, "يوم", "يومين", "أيام", "يومًا")}` : fdate(d);
}

/** 11:56 أو 1:02:05 */
export function clock(x: number) {
  x = Math.max(0, Math.floor(x));
  const h = Math.floor(x / 3600),
    m = Math.floor((x % 3600) / 60),
    s = x % 60,
    p = (n: number) => String(n).padStart(2, "0");
  return (h ? `${h}:${p(m)}` : p(m)) + ":" + p(s);
}
export function parseClock(s: string): number | null {
  const m = /^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})$/.exec(s.trim());
  if (!m || +m[3] > 59 || (m[1] && +m[2] > 59)) return null;
  return +(m[1] ?? 0) * 3600 + +m[2] * 60 + +m[3];
}
export function duration(sec: number) {
  const m = Math.max(1, Math.round(sec / 60));
  return m >= 60 ? `${Math.floor(m / 60)} س${m % 60 ? ` ${m % 60} د` : ""}` : `${m} د`;
}
/** رمز الريال السعودي الرسمي. خطه مرفق مع الموقع عشان يطلع على كل الأجهزة */
export const SAR = "\u20C1";
const money = (halalas: number) => (halalas / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });
/** المبلغ مع الرمز، معزول الاتجاه عشان يبقى الرمز يسار الرقم */
export const sar = (halalas: number) => `\u2066${SAR}\u00a0${money(halalas)}\u2069`;
/** للرسائل وملفات Excel: خارج الموقع الرمز ممكن ما يظهر */
export const sarText = (halalas: number) => `${money(halalas)} ريال`;
export const num = (n: number) => n.toLocaleString("en-US");
/** الحجم معزول الاتجاه (LRI…PDI) عشان يظهر 2.7 MB صح داخل العربي */
export const bytes = (n: number) =>
  `\u2066${n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`}\u2069`;

/** عدد مع المعدود بالعربي الصحيح: نتيجة واحدة، نتيجتان، 7 نتائج، 12 نتيجة */
export function count(n: number, one: string, two: string, few: string, many: string, feminine = false) {
  if (n === 1) return feminine ? `${one} واحدة` : one;
  if (n === 2) return two;
  const r = n % 100;
  return r >= 3 && r <= 10 ? `${n} ${few}` : `${n} ${many}`;
}
export const results = (n: number) =>
  n === 0 ? "ما فيه نتائج" : count(n, "نتيجة", "نتيجتان", "نتائج", "نتيجة", true);
export const elements = (n: number) =>
  n === 0 ? "بدون عناصر" : n === 1 ? "عنصر واحد" : count(n, "عنصر", "عنصران", "عناصر", "عنصرًا");
export const days = (n: number) => (n === 1 ? "يوم واحد" : count(n, "يوم", "يومين", "أيام", "يومًا"));
export const questionsN = (n: number) =>
  n === 1 ? "سؤال واحد" : count(n, "سؤال", "سؤالان", "أسئلة", "سؤالًا");

export const minutesN = (n: number) => (n === 1 ? "دقيقة واحدة" : count(n, "", "دقيقتين", "دقائق", "دقيقة"));
export const people = (n: number) => count(n, "شخص واحد", "شخصين", "أشخاص", "شخصًا");
export const marks = (n: number) => count(n, "درجة واحدة", "درجتان", "درجات", "درجة");
export const lessonsN = (n: number) => (n === 1 ? "درس واحد" : count(n, "درس", "درسين", "دروس", "درسًا"));
export const freeN = (n: number) =>
  n === 1 ? "درس مجاني واحد" : count(n, "درس مجاني", "درسان مجانيان", "دروس مجانية", "درسًا مجانيًا");

/** وقت بداية الاختبار بتوقيت الرياض. بدون وقت = بداية اليوم */
export const examAt = (day: string, time: string | null) =>
  new Date(`${day}T${time ?? "00:00"}:00+03:00`).getTime();
export const ftime = (day: string, time: string) =>
  new Date(examAt(day, time)).toLocaleTimeString(AR, { hour: "numeric", minute: "2-digit", timeZone: TZ });
export const examWhen = (day: string, time: string | null) =>
  `${fdate(day)}${time ? `، الساعة ${ftime(day, time)}` : ""}`;
const inDays = (n: number) => (n === 1 ? "بكرة" : `بعد ${days(n)}`);
export function examLeft(day: string, time: string | null) {
  const n = daysUntil(day);
  if (!time) return n < 0 ? "انتهى" : n === 0 ? "اليوم" : inDays(n);
  const m = Math.floor((examAt(day, time) - Date.now()) / 6e4);
  if (m <= 0) return n < 0 ? "انتهى" : "بدأ";
  if (m >= 1440) return inDays(n);
  const h = Math.floor(m / 60);
  return h < 1 ? "باقي أقل من ساعة" : `باقي ${count(h, "ساعة", "ساعتين", "ساعات", "ساعة")}`;
}
