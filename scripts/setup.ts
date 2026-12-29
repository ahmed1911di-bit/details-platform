/**
 * تجهيز أول مرة: المواد الثلاث بأسمائها ورموزها وفصولها الحقيقية، وحساب المدير، ومسودات النصوص.
 * آمن للتكرار: ما يمسح ولا يغيّر شيئًا موجودًا.
 */
import { seedBank, seedDividers, seedLevels } from "./bank";
import { eq } from "drizzle-orm";
import { closeDb, courses, db, folders, items, sections, settings, surveyQuestions, users } from "../src/db";
import { DEFAULTS } from "../src/lib/settings";
import {
  applyStructure,
  applyTexts,
  applyTweaks,
  applyWords,
  applyHeads,
  applyExamLinks,
  applyPrivacyDevice,
  applyPrivacyPlan,
  applyFaqOffline,
  applyPrivacyInbox,
  applyPrivacyTrim,
  applyPlanModel,
  applyPrices,
} from "./structure";
import { applyIntros } from "./intros";
import { applyPlans } from "./plans";
import { LEGAL } from "./texts";

const COURSES = [
  {
    slug: "java-1",
    name: "Java 1",
    nameAr: "مقدمة في برمجة الحاسب",
    code: "CS1140",
    description: "أساسيات البرمجة بلغة Java: المتغيرات، والشروط، والحلقات، والدوال، والمصفوفات.",
    chapters: [
      "Introduction to Java",
      "Variables and Operators",
      "Selection Statements",
      "Loops",
      "Methods",
      "Arrays",
      "Processing Arrays",
    ],
  },
  {
    slug: "java-2",
    name: "Java 2",
    nameAr: "البرمجة الشيئية",
    code: "CS1241",
    description: "الكلاسات، والوراثة، وتعدد الأشكال، والواجهات، والاستثناءات، وGenerics، وواجهات GUI.",
    chapters: [
      "Classes and Objects",
      "Inheritance",
      "Polymorphism",
      "Abstract Classes and Interfaces",
      "Exception Handling",
      "Generic Classes and Methods",
      "GUI Components",
    ],
  },
  {
    slug: "java-3",
    name: "Java 3",
    nameAr: "تراكيب البيانات",
    code: "CS1242",
    description: "تراكيب البيانات بلغة Java.",
    chapters: [],
  },
];
const FAQ = [
  { q: "كم مدة الاشتراك؟", a: "لين نهاية الفصل الدراسي الحالي. تاريخ الانتهاء يظهر لك قبل الدفع وفي لوحتك." },
  {
    q: "أقدر أشاهد قبل ما أشتري؟",
    a: "نعم. قسم «ابدأ هنا» مجاني بالكامل، وأي درس عليه علامة «مجاني» مفتوح للجميع.",
  },
  { q: "كم جهاز أقدر أستخدم؟", a: "جهازان كحد أقصى. الدخول من جهاز ثالث يطلّع أقدم جهاز، وننبهك قبلها." },
  {
    q: "أقدر أحمّل الفيديوهات؟",
    a: "نعم. من صفحة الفيديو، أو «حمّل المقاطع» في صفحة المادة. تنحفظ داخل الموقع على جهازك وتشوفها بدون نت لين ينتهي اشتراكك. وملفات PDF تنزل عندك عادي.",
  },
  { q: "وش طرق الدفع؟", a: "مدى، وApple Pay، وفيزا وماستركارد." },
];
const SURVEY = [
  { type: "rating" as const, prompt: "قيّم الشرح بشكل عام", options: [] },
  { type: "rating" as const, prompt: "قيّم ترتيب المحتوى وسهولة الوصول له", options: [] },
  {
    type: "choice" as const,
    prompt: "وش أكثر شي فادك؟",
    options: ["فيديوهات الشرح", "حلول اللابات", "بنك الاختبارات", "الاختبارات القصيرة", "خطط المذاكرة"],
  },
  { type: "text" as const, prompt: "وش تقترح نحسّنه؟", options: [] },
];
const price = Math.round(Number(process.env.DEFAULT_PRICE ?? 200) * 100);

for (const [position, { chapters, ...c }] of COURSES.entries()) {
  if ((await db.select().from(courses).where(eq(courses.slug, c.slug)))[0]) continue;
  await db.transaction(async (tx) => {
    const [co] = await tx
      .insert(courses)
      .values({ ...c, price, position })
      .returning();
    let p = 0;
    const sec = async (
      kind: "start" | "chapter" | "tutorials" | "exams" | "end",
      title: string,
      number?: number,
    ) =>
      (
        await tx.insert(sections).values({ courseId: co.id, kind, title, number, position: p++ }).returning()
      )[0];
    await sec("start", "ابدأ هنا");
    for (const [i, t] of chapters.entries()) {
      const s = await sec("chapter", `Chapter ${i + 1} | ${t}`, i + 1);
      await tx
        .insert(folders)
        .values(DEFAULTS.folderTemplate.map((name, position) => ({ sectionId: s.id, name, position })));
    }
    await sec("tutorials", "شروحات إضافية (Tutorials)");
    await sec("exams", "بنك الاختبارات");
    const end = await sec("end", "نهاية المادة");
    await tx.insert(items).values({
      courseId: co.id,
      sectionId: end.id,
      type: "survey",
      title: "استبيان نهاية الكورس",
      status: "published",
      notifiedAt: new Date(),
    });
    await tx
      .insert(surveyQuestions)
      .values(SURVEY.map((q, position) => ({ ...q, courseId: co.id, position })));
  });
  console.log(`انضافت ${c.name} (${c.code})`);
}
await db
  .insert(settings)
  .values([
    { key: "faq", value: FAQ },
    { key: "legal", value: LEGAL },
  ])
  .onConflictDoNothing();

await applyStructure();
await applyTweaks();
await applyTexts();
await applyWords();
await applyHeads();
await applyPrices();
await applyPlanModel();
await applyPlans();
await applyFaqOffline();
await applyPrivacyInbox();
await applyPrivacyTrim();
await applyPrivacyDevice();
await applyPrivacyPlan();
// الفيديو النموذج كماليات: لو تعذّر ما يوقف تشغيل الموقع
await applyIntros().catch((e) => console.error("تعذّر فيديو التعريف النموذج", e));

const phone = process.env.ADMIN_PHONE?.trim() || null,
  email = process.env.ADMIN_EMAIL?.trim().toLowerCase() || null;
if (phone && !/^05\d{8}$/.test(phone)) throw new Error("ADMIN_PHONE لازم يكون بصيغة 05XXXXXXXX");
if (phone || email) {
  const [u] = await db
    .select()
    .from(users)
    .where(phone ? eq(users.phone, phone) : eq(users.email, email!));
  if (!u)
    await db
      .insert(users)
      .values({ phone, email, name: process.env.ADMIN_NAME?.trim() || "المدير", role: "admin" });
  else if (!phone && !u.emailVerifiedAt && u.role !== "admin")
    throw new Error("ADMIN_EMAIL مسجل في حساب طالب وغير مؤكد. أكّده من «حسابي» أو استخدم ADMIN_PHONE");
  else if (u.role !== "admin") await db.update(users).set({ role: "admin" }).where(eq(users.id, u.id));
  console.log(
    `حساب المدير جاهز: ${phone ?? email}. أول مرة: اضغط «نسيت كلمة المرور» في صفحة الدخول وعيّن كلمة مرور.`,
  );
} else console.log("تنبيه: عرّف ADMIN_PHONE أو ADMIN_EMAIL وأعد التشغيل عشان ينضاف حساب المدير.");
await seedBank();
await seedLevels();
await seedDividers();
await applyExamLinks();
await closeDb();
