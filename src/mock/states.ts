import type { LoginSample } from "@/components/login";
import type { MyQ } from "@/components/my-question";
import type { PayKind } from "@/components/pay-state";
import type { Outcome } from "@/integrations/types";

const ago = (min: number) => new Date(Date.now() - min * 6e4).toISOString();
export const MOCK_COURSE = { name: "Java 2", slug: "java-2", until: "24 مارس 2027" };

export const MOCK_LOGIN: { label: string; when: string; sample: LoginSample }[] = [
  {
    label: "ينتظر الرمز",
    when: "بعد registerSend. العداد 300 ثانية، وإعادة الإرسال بعد 45",
    sample: { step: "upCode", life: 287 },
  },
  {
    label: "رمز غلط",
    when: "register ترجع 400 مع عدد المحاولات الباقية",
    sample: { step: "upCode", life: 240, err: "الرمز غير صحيح. باقي لك محاولة واحدة." },
  },
  {
    label: "انتهت صلاحية الرمز",
    when: "العداد وصل صفر، أو الخادم رجّع 400",
    sample: { step: "upCode", life: 0 },
  },
  {
    label: "انقفلت المحاولات",
    when: "429 مع locked: true",
    sample: { step: "locked", err: "تجاوزت عدد المحاولات. حاول بعد 10 دقائق." },
  },
  { label: "جهاز جديد", when: "login ترجع code", sample: { step: "newDevice", life: 295 } },
  { label: "جهاز ثالث", when: "loginCode ترجع confirm", sample: { step: "device" } },
];
export const MOCK_PAY: { kind: PayKind; label: string; when: string }[] = [
  { kind: "paid", label: "نجح الدفع", when: "order.status = paid" },
  { kind: "free", label: "سعر صفر أو كوبون كامل", when: "paid ومبلغها 0" },
  { kind: "failed", label: "فشل الدفع", when: "order.status = failed" },
  { kind: "cancelled", label: "رجع بدون دفع", when: "pending ومعه back=1" },
  { kind: "refunded", label: "استرداد", when: "order.status = refunded" },
];
export const MOCK_VIDEO: { status: number; message: string; when: string }[] = [
  { status: 401, message: "", when: "ما فيه جلسة" },
  { status: 403, message: "", when: "ما عنده اشتراك فعّال" },
  { status: 410, message: "", when: "الرابط الموقّع انتهى أو انسحب" },
  { status: 429, message: "", when: "حد طلبات الفيديو" },
  { status: 0, message: "", when: "انقطع النت" },
  { status: 500, message: "تعذّر تشغيل الفيديو. تأكد من الاتصال وحاول مرة ثانية.", when: "أي خطأ ثاني" },
];
export const MOCK_NOTIFS = [
  { id: "1", type: "answer", text: "جاوب المدرّس على سؤالك", link: "/questions", read: false, at: ago(3) },
  {
    id: "2",
    type: "content",
    text: "نزل درس جديد في Java 2: Overriding Methods",
    link: "/courses/java-2",
    read: false,
    at: ago(50),
  },
  { id: "3", type: "ann", text: "إعلان: موعد الميد", link: "/announcements", read: true, at: ago(300) },
  {
    id: "4",
    type: "expiry",
    text: "باقي 7 أيام على انتهاء اشتراكك في Java 2",
    link: "/my",
    read: true,
    at: ago(1500),
  },
  {
    id: "5",
    type: "refund",
    text: "تم استرداد 199 ريال عن Java 1، وانقفلت المادة",
    link: "/account",
    read: true,
    at: ago(4000),
  },
];
export const MOCK_QUESTIONS: MyQ[] = [
  {
    id: "m1",
    status: "new",
    sec: 95,
    at: ago(20),
    itemId: "x",
    course: "Java 2",
    title: "Chapter 3 (Part 2) | Overriding Methods",
    body: "وش الفرق بين Overriding و Overloading؟",
    answer: "",
  },
  {
    id: "m2",
    status: "published",
    sec: null,
    at: ago(2000),
    itemId: "x",
    course: "Java 2",
    title: "Chapter 1 (Part 2) | Constructors",
    body: "لازم أكتب Constructor فاضي دايمًا؟",
    answer:
      "لا. إذا ما كتبت أي Constructor تضيفه Java لك. إذا كتبت واحدًا بمعاملات واحتجت الفاضي، تكتبه بنفسك.",
  },
  {
    id: "m3",
    status: "archived",
    sec: 12,
    at: ago(5000),
    itemId: "x",
    course: "Java 2",
    title: "Chapter 6 (Part 1) | Generics",
    body: "متى الاختبار؟",
    answer: "",
  },
];
export const MOCK_OUTCOMES: { label: string; r: Outcome }[] = [
  { label: "ما فيه خادم للحين", r: { state: "not-connected" } },
  { label: "رفض الخادم", r: { state: "failed", message: "أرسلت طلبات كثيرة. حاول بعد ساعة." } },
];
