import type { ItemKind } from "@/components/ui";

/** أقسام الصفحة الرئيسية بترتيبها الأساسي. note: للمدرس بس */
export const HOME_SECS = {
  says: { label: "آراء الطلاب", title: "آراء الطلاب", note: "تطلع إذا فيه رأي واحد على الأقل" },
  courses: { label: "المواد", title: "المواد", note: "المشترك يشوف مادته هنا" },
  stats: { label: "أرقام المواد", title: "وش داخل المواد", note: "أرقام فعلية تنحسب من المحتوى المنشور" },
  steps: { label: "كيف تذاكر معنا", title: "كيف تذاكر معنا", note: "" },
  path: { label: "وش تلقى في المواد", title: "وش تلقى في المواد", note: "" },
  about: { label: "نبذة عنك", title: "", note: "تطلع إذا كتبت النبذة" },
  join: { label: "كيف تشترك", title: "كيف تشترك", note: "ما تطلع للمشترك" },
  faq: { label: "أسئلة شائعة", title: "أسئلة شائعة", note: "الأسئلة نفسها من تبويب «الأسئلة الشائعة»" },
  more: { label: "مواد ثانية", title: "مواد ثانية", note: "للمشترك بس: المواد اللي ما اشترك فيها" },
  last: { label: "الدعوة في آخر الصفحة", title: "جاهز تبدأ؟", note: "ما تطلع للمشترك" },
} as const;
export type HomeSec = keyof typeof HOME_SECS;
export const HOME_KEYS = Object.keys(HOME_SECS) as [HomeSec, ...HomeSec[]];
export type Row = { t: string; d: string };
export type Home = {
  /** شريط فوق الصفحة الرئيسية. until: آخر يوم يطلع فيه، فاضي = لين توقفه */
  bar: { on: boolean; text: string; url: string; label: string; until: string };
  /** btn: زر «شوف المواد»، to: وين يودي، free: زر «جرّب درس مجاني»، line: السطر الصغير تحت، pic: صورة بدل الرسمة */
  hero: { btn: string; to: string; free: boolean; line: string; pic: string };
  order: HomeSec[];
  off: HomeSec[];
  titles: Partial<Record<HomeSec, string>>;
  steps: Row[];
  path: Row[];
  join: Row[];
  last: { d: string; btn: string };
  /** ترتيب المواد في الرئيسية، واللي ما تطلع فيها */
  courses: string[];
  noCourse: string[];
  foot: { text: string; social: boolean; links: { t: string; u: string }[] };
  seo: { title: string; desc: string };
};
/** الكلام الأساسي: يطلع إذا الخانة فاضية */
export const HOME_TEXT = {
  btn: "شوف المواد",
  line: "لطلاب كلية الحاسب في جامعة الإمام",
  last: "اختر مادتك، وابدأ من أول درس.",
  foot: "شروحات مواد Java لطلاب كلية الحاسب في جامعة الإمام محمد بن سعود الإسلامية.",
  seo: { title: "ديتيلز", desc: "شروحات Java لطلاب جامعة الإمام" },
  steps: [
    { t: "شوف شرح الدرس", d: "مقاطع مقسّمة، وكل مقطع يشرح فكرة على كود." },
    { t: "تدرّب بالكويز", d: "أسئلة تكشف لك وش اللي ما ثبت." },
    { t: "حل اللاب بنفسك", d: "وبعدها شف فيديو الحل وقارن." },
    { t: "راجع أخطاءك", d: "كل سؤال غلطت فيه ينحفظ لك في «أخطائي»." },
  ],
  path: [
    { t: "شرح بالفيديو", d: "مقسّم على أجزاء، وكل جزء يشرح فكرة على كود." },
    { t: "اللابات", d: "ورقة اللاب وفيديو حله. حاول بنفسك قبل ما تشوفه." },
    { t: "تدريبات", d: "أسئلة على الأفكار اللي ما تغطيها اللابات." },
    { t: "اختبارات سابقة", d: "أسئلة من اختبارات سابقة ومعها حلها." },
  ],
  join: [
    { t: "سجّل", d: "باسمك وجوالك وبريدك." },
    { t: "ادفع", d: "بمدى أو Apple Pay أو البطاقة، لوحدك أو مع مجموعة بسعر أقل." },
    { t: "ابدأ", d: "تنفتح لك المادة، وتكمل من أي جهاز من نفس الدقيقة." },
  ],
};
/** أيقونات «وش تلقى في المواد» بترتيب الأسطر */
export const PATH_ICONS: ItemKind[] = ["video", "code", "pdf", "exam"];
export const HOME: Home = {
  bar: { on: false, text: "", url: "", label: "", until: "" },
  hero: { btn: "", to: "", free: true, line: "", pic: "" },
  order: HOME_KEYS,
  off: ["stats"],
  titles: {},
  steps: [],
  path: [],
  join: [],
  last: { d: "", btn: "" },
  courses: [],
  noCourse: [],
  foot: { text: "", social: false, links: [] },
  seo: { title: "", desc: "" },
};
/** قسم جديد ما كان وقت الحفظ يروح لمكانه الأساسي، وما يضيع */
export const homeOrder = (o: HomeSec[]) => {
  const l = o.filter((k, i) => k in HOME_SECS && o.indexOf(k) === i);
  for (const k of HOME_KEYS) if (!l.includes(k)) l.splice(HOME_KEYS.indexOf(k), 0, k);
  return l;
};
/** رتّب المواد مثل ما اختار، والجديدة في الآخر */
export const homeCourses = <T extends { id: string }>(l: T[], h: Home) =>
  l
    .filter((c) => !h.noCourse.includes(c.id))
    .sort((a, b) => {
      const n = (x: T) => (h.courses.includes(x.id) ? h.courses.indexOf(x.id) : 1e3 + l.indexOf(x));
      return n(a) - n(b);
    });
/** رابط داخل الموقع أو https */
export const okLink = (u: string) => !u || /^(\/(?!\/)|#[\w-]+$|https:\/\/)/.test(u);
