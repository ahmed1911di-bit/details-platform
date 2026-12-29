/**
 * خطط أحمد نفسها، بكلامه وترتيبه، وكل سطر مربوط بدروسه الموجودة في المادة: يشوف شرح التشابتر، ثم التتوريال، ثم
 * التجميعات. تتركب مرة وحدة، وما تلمس خطة عدّلها أحمد من لوحة التحكم
 */
import { asc, eq } from "drizzle-orm";
import { courses, db, folders, items, sections, settings, studyPlans } from "@/db";
import type { PlanStep, StepKind } from "@/db/schema";
import { DATA } from "./structure-data";

/** قسم (رقم تشابتر أو اسمه)، ثم المجلد، ثم عنوان الدرس */
type Pick = [sec: number | string, folder?: RegExp | null, title?: RegExp];
type Line = { h: string } | { t: string; k?: StepKind; text?: string; pick?: Pick[] };
type Spec = { body: string; steps: Line[] };

const EXPLAIN = /^شرح التشابتر$/,
  LABS = /^اللابات$/,
  AHMED = /تتوريال أحمد/,
  GATHER = /^التجميعات$/,
  PAST = /^اختبارات سابقة$/,
  MOCK = /^اختبارات تجريبية$/;
const explain = (n: number, t = "شرح التشابتر", text = ""): Line => ({
  t,
  k: "lessons",
  text,
  pick: [[n, EXPLAIN]],
});
/** ورقة الأسئلة، وشرح الاكسرسايز المطلوب، والحل */
const tut = (n: number, ex: number, t: string, text = ""): Line => ({
  t,
  k: "lessons",
  text,
  pick: [[n, AHMED, new RegExp(`Exercise ${ex}\\b|الأسئلة|الحل`)]],
});
const lab = (
  ch: number,
  n: number,
  t = `Lab ${n}`,
  title = new RegExp(`^Lab ${n}\\b(?!.*التكملة)`),
): Line => ({
  t,
  k: "lab",
  pick: [[ch, LABS, title]],
});
const gather = (sec: string, title: RegExp | undefined, t: string, text = ""): Line => ({
  t,
  k: "lessons",
  text,
  pick: [[sec, GATHER, title]],
});
const past = (sec: string, t: string, text = "", title?: RegExp): Line => ({
  t,
  k: "quiz",
  text,
  pick: [[sec, PAST, title]],
});
const mock = (sec: string, t: string, text = "", title?: RegExp): Line => ({
  t,
  k: "quiz",
  text,
  pick: [[sec, MOCK, title]],
});
const task = (t: string, text = ""): Line => ({ t, k: "task", text });

export const PLANS: Record<string, Record<string, Spec>> = {
  "java-1": {
    Quiz: {
      body: "",
      steps: [
        { h: "Chapter 2" },
        {
          t: "مراجعة تشابتر 2 مع اللاب",
          k: "lessons",
          pick: [
            [2, EXPLAIN],
            [2, LABS],
          ],
        },
        { h: "Chapter 3" },
        {
          t: "مراجعة تشابتر 3 مع اللاب",
          k: "lessons",
          pick: [
            [3, EXPLAIN],
            [3, LABS],
          ],
        },
        { h: "التجميعات" },
        gather(
          "Quiz",
          undefined,
          "التجميعات",
          "أغلبها أسئلة آوتبوت وإيرورز وبعض المفاهيم البسيطة اللي ممكن تجي كخيارات.\n\nكتابة الكود نادر تجي بالكويز الأول، فتقدرون تكتفون مبدئيًا بأسئلة اللابات.\n\nكل مقطع فيه جدول زمني على أرقام الصفحات، فإذا تبي شرح سؤال معين خذ رقم صفحته وروح لوقته بالمقطع.",
        ),
      ],
    },
    "Lab Exam 1": {
      body: "قسموا السؤال إلى ٣ أجزاء:\n\n**1. Input**\nأي سؤال يطلب من اليوزر يدخل بعض القيم. استنتجوها من السؤال أو من الآوتبوت، واطبعوا رسالة لليوزر ثم خلوه يدخل القيمة.\n\n**2. Calculations**\nافهموا السؤال عن وش: خصم، مبالغ، نسب، أسعار. وشوفوا العلاقة بين القيم المدخلة والقيم النهائية.\n\n**3. Output**\nحاولوا تطلعون بآوتبوت مقارب للاكزامبلز. حتى لو ما عرفتوا تحلون السؤال كامل، قلدوا الآوتبوت.\n\nأي شيء بتكتبونه بتأخذون عليه درجة: تعريف السكانر، جمل الطباعة، تعريف المتغيرات. لا تهملون أي شيء.",
      steps: [
        { h: "Chapter 1" },
        explain(1, "شرح التشابتر", "تفهمون التشابتر بشكل سريع لأنه يعطيكم مقدمة عن البرمجة"),
        { h: "Chapter 2" },
        explain(2, "شرح التشابتر كامل"),
        { t: "اللابات التابعة له", k: "lab", pick: [[2, LABS]] },
        { h: "Chapter 3" },
        explain(3, "شرح التشابتر كامل"),
        { t: "اللابات التابعة له", k: "lab", pick: [[3, LABS]] },
        { h: "بعد ما تتقنون التشابترز واللابات" },
        gather("Lab Exam 1", undefined, "أسئلة التدريب"),
        past(
          "Lab Exam 1",
          "الاختبارات السابقة",
          "شوفوا شرح الاختبار الأول، ولابد تعيدون تطبقون كل شيء بعد ما ينتهي المقطع. ثم حاولوا تحلون الملف الثاني بأنفسكم، ولو ما عرفتوا شوفوا الشرح كامل ثم أعيدوا الحل.",
        ),
      ],
    },
    Midterm: {
      body: "جزئية الاختبار إلى تشابتر 6 لاب 8.\n\nأي تشابتر مذاكرينه من قبل وفاهمينه ما يحتاج تعيدون شرحه إلا إذا ناسيين.",
      steps: [
        { h: "القسم الأول: Chapter 2" },
        explain(2),
        lab(2, 1),
        lab(2, 2),
        { h: "Chapter 3" },
        explain(3),
        lab(3, 3),
        lab(3, 4),
        { h: "Chapter 4 ( Loops )" },
        {
          t: "شرح التشابتر",
          k: "lessons",
          pick: [[4, EXPLAIN, /^(?!.*(GCD|Tuition|Prime Numbers))/]],
        },
        {
          t: "الأمثلة الثلاثة",
          k: "lessons",
          text: "يُفضل تذاكرونها بعد شرح التشابتر ( GCD , Tuition, Prime numbers )",
          pick: [[4, EXPLAIN, /GCD|Tuition|Prime Numbers/]],
        },
        { ...lab(4, 5), text: "معكم أول 3 أسئلة فقط" } as Line,
        { ...lab(4, 6), text: "معكم أول 4 أسئلة فقط" } as Line,
        { h: "بعدها تدخلون على التجميعات" },
        {
          t: "تشابتر 2 و 3 و 4 اوتبوت وإيرورز",
          k: "lessons",
          pick: [
            ["Quiz", GATHER, /^Chapter [23] \| Output/],
            ["Midterm", GATHER, /^Chapter 4 \|(?!.*كتابة كود)/],
          ],
        },
        gather("Midterm", /^Chapter 4 \| كتابة كود/, "تشابتر 4 كتابة كود"),
        { h: "القسم الثاني: Chapter 5" },
        explain(5),
        lab(5, 7),
        { h: "Chapter 6" },
        {
          t: "شرح التشابتر",
          k: "lessons",
          pick: [[6, EXPLAIN, /^(?!.*(ملخص|مراجعة))/]],
        },
        { t: "مراجعة التشابتر ( مهم )", k: "lessons", pick: [[6, EXPLAIN, /ملخص|مراجعة/]] },
        lab(6, 8),
        lab(6, 5, "تكملة لاب 5 - آخر 3 اكسرسايز", /^Lab 5\b.*التكملة/),
        lab(6, 6, "تكملة لاب 6 - اكسرسايز 5", /^Lab 6\b.*التكملة/),
        { h: "بعدها تدخلون على التجميعات" },
        gather("Midterm", /^Chapter 5 & 6 \|/, "تشابتر 5 و 6 اوتبوت وإيرورز"),
        gather("Midterm", /^Chapter 4 - 6 \|/, "أسئلة إضافية على تشابتر 4 و 5 و 6"),
        gather("Midterm", /^Chapter 6 \| كتابة كود/, "تشابتر 6 كتابة كود"),
        gather("Midterm", /^مراجعة الميد/, "مراجعة الميد"),
        { h: "آخر شيء" },
        mock("Midterm", "الاختبارات التجريبية", "اطبعوها، وسووا مؤقت ساعة ونص، وحلوها على الورق."),
      ],
    },
    "Lab Exam 2": {
      body: "جزئية الاختبار إلى تشابتر ٧، لاب ١٠.\n\nلازم تتقنون أول ٦ تشابترز اللي كانت معكم بالميد. إذا مذاكرين له زين ما يحتاج تعيدونه.",
      steps: [
        { h: "Chapter 7" },
        explain(7),
        lab(7, 9),
        lab(7, 10),
        { h: "بعد ما تخلصونه" },
        gather("Lab Exam 2", undefined, "تجميعات الأكواد من البداية", "المستوى يبدأ من الأسهل إلى الأصعب"),
      ],
    },
    Final: {
      body: "الاختبار عبارة عن خيارات واوتبوت وايرورز وكتابة كود.",
      steps: [
        { h: "قبل الجزئية الجديدة" },
        {
          t: "تجميعات خطة الميد والتشابترات السابقة",
          k: "lessons",
          text: "مطلوب منكم تتقنون خطة الميد كاملة مع تجميعات التشابترات السابقة، وتحديدًا الآوتبوت والايرورز.",
          pick: [["Midterm", GATHER]],
        },
        gather("Lab Exam 2", undefined, "تجميعات اللاب الثاني", "لأن الكود غالبًا يكون على نفس التشابتر."),
        { h: "Chapter 8" },
        explain(8),
        lab(8, 11, "لاب 11"),
        { t: "تدريب على أفكار التشابتر", k: "lessons", pick: [[8, /تدريبات/]] },
        { h: "Chapter 9" },
        explain(9),
        lab(9, 12, "لاب 12"),
        { h: "Chapter 10" },
        explain(10),
        lab(10, 13, "لاب 13"),
        { h: "بعد ما تخلصونها" },
        gather(
          "Final",
          undefined,
          "تجميعات تشابتر ٧ و ٨ و ٩ و ١٠",
          "أسئلة تشابتر 8 و 9 و 10 غالبًا خيارات أو اوتبوت أو ايرورز، ونادر تجي كتابة كود. لتشابتر 8 فيه سؤالين كتابة كود للتدريب، وفيه أسئلة في قسم Makeup Lab.",
        ),
        past("Final", "الفاينلز السابقة", "أغلب أسئلتها محلولة بالتجميعات.\n\nبالتوفيق للجميع"),
      ],
    },
  },
  "java-2": {
    "Lab Exam 1": {
      body: "",
      steps: [
        { h: "Chapter 1" },
        explain(1, "شرح التشابتر الأول كامل"),
        tut(1, 1, "تتوريال أحمد 1 ( اكسرسايز 1 )"),
        { h: "Chapter 2" },
        explain(2, "شرح التشابتر الثاني كامل"),
        tut(2, 1, "تتوريال أحمد 2 ( اكسرسايز 1 )"),
        { h: "Chapter 3" },
        explain(3, "شرح التشابتر الثالث كامل"),
        tut(3, 2, "تتوريال أحمد 3 ( اكسرسايز 2 )"),
        { h: "بعد ما تنتهون من الشرح" },
        past(
          "Lab Exam 1",
          "الاختبارات السابقة",
          "مرتبة من الأحدث للأقدم. مستواها أغلبه بسيط والأفكار متقاربة.",
        ),
        { h: "اختياري، خلوه آخر شيء" },
        {
          t: "تتوريال 3 - اكسرسايز 1",
          k: "lessons",
          text: "يغطي الكومبزشن مع الآراي، واحتمال ضعيف أنه يجيكم.\n\nوبالتوفيق للجميع",
          pick: [[3, AHMED, /Exercise 1\b/]],
        },
      ],
    },
    Midterm: {
      body: "شرح التشابتر والتتوريال إذا مذاكرينه من أول ما يحتاج تعيدونه.\n\n## توزيع الاختبار\n| الجزء | الدرجة |\n| 8 خيارات | 4 |\n| آوتبوت | 5 |\n| 4 إيرورز | 6 |\n| إكمال الكود | 5 |\n\nفي الإيرورز: نص درجة على تحديد الخطأ، ودرجة على التوضيح أو التصحيح. وإكمال الكود غالبًا على التشابتر الرابع.",
      steps: [
        ...[
          [1, 1],
          [2, 1],
          [3, 2],
          [4, 1],
        ].flatMap(([n, ex]): Line[] => [
          { h: `Chapter ${n}` },
          explain(n),
          tut(n, ex, `تتوريال أحمد ${n} - اكسرسايز ${ex}`),
          gather("Midterm", new RegExp(`^Chapter ${n} \\|`), `تجميعات تشابتر ${n}`),
        ]),
        { h: "بعد ما تخلصون التجميعات" },
        past("Midterm", "ميد الفصل الأول 1447", "عليه علامة «مهم جدًا»", /الفصل الأول 1447/),
        past(
          "Midterm",
          "باقي الميدات",
          "تراجعونها عشان تتعودون على طريقة الأسئلة",
          /^(?!.*الفصل الأول 1447)/,
        ),
        mock("Midterm", "الاختبارات التجريبية", "تحلونها على الورق خلال ساعة"),
        { h: "إذا وقتكم ضيق" },
        task(
          "أهم التجميعات",
          "## Chapter 2\nالخيارات\n\n## Chapter 3\n- الخيارات من سؤال 14\n- الآوتبوت من سؤال 6\n- الإيرورز 11 و 13 و 14 و 15\n- سؤال الإكمال\n\n## Chapter 4\n- الخيارات من سؤال 23\n- الآوتبوت من سؤال 9\n- الإيرورز من سؤال 10\n- أسئلة الإكمال كاملة\n\nوفالكم أعلى الدرجات",
        ),
      ],
    },
    Quiz: {
      body: "",
      steps: [
        explain(5, "شرح التشابتر الخامس كامل"),
        gather(
          "Quiz",
          undefined,
          "التجميعات",
          "البارت الأول من أسئلة الخيارات صعب شوي ويركز عالآوتبوت. لو واجهتوا صعوبة ابدؤوا بالبارت الثاني، ولابد ترجعون للأول.\n\nأول سؤالين من أسئلة الآوتبوت طويلة لأنها من فاينلز. تقدرون تبدون من السؤال الثالث وترجعون لها إذا خلصتوا.",
        ),
      ],
    },
    "Lab Exam 2": {
      body: "",
      steps: [
        { h: "Chapter 6" },
        {
          t: "شرح التشابتر السادس إلى البارت السابع",
          k: "lessons",
          pick: [[6, EXPLAIN, /Part [1-7]\b/]],
        },
        tut(6, 1, "تتوريال أحمد 6 ( اكسرسايز 1 )"),
        { h: "بعد ما تخلصون" },
        past("Lab Exam 2", "الاختبارات السابقة"),
        mock("Lab Exam 2", "الاختبارات التجريبية", "مستواها أعلى شوي لكن تدربكم على الجينرك أكثر."),
        { h: "طلاب التجسير فقط" },
        explain(4, "تراجعون التشابتر الرابع"),
        tut(4, 1, "تتوريال أحمد ٤ - اكسرسايز ١"),
        past("Lab Exam 2", "أفكار الصباحي", "تتدربون عليها", /^Lab Exam 2/),
        past("Lab Exam 2", "اللاب البديل", "تشيكون عليه، يغطي أغلب التشابترات ومنها الخامس", /^Makeup/),
        mock("Lab Exam 2", "آخر اختبار تجريبي", "يغطي الجينرك مع مفاهيم التشابتر الرابع", /Subscription/),
        { h: "اللي عندهم لاب بديل" },
        {
          t: "كل التشابترات السابقة",
          k: "lessons",
          text: "يغطي من الأول للسادس، فلابد تتدربون على كل التشابترات السابقة. لكل تشابتر تتوريال أحمد، ما عدا الخامس تدريبه في مجلد ايڤالويشن.",
          pick: [
            [1, AHMED],
            [2, AHMED],
            [3, AHMED],
            [4, AHMED],
            [5, /ايڤالويشن/],
            [6, AHMED],
          ],
        },
      ],
    },
    Final: {
      body: "وكذا إن شاء الله تكونون مستعدين للفاينل.",
      steps: [
        { h: "لابد تتقنون" },
        gather("Midterm", undefined, "تجميعات الميد"),
        gather("Quiz", undefined, "تجميعات الكويز"),
        { h: "Chapter 6" },
        explain(6, "شرح التشابتر السادس"),
        gather("Final", /^Chapter 6 \|/, "تجميعات التشابتر السادس"),
        { h: "Chapter 7" },
        explain(
          7,
          "شرح التشابتر السابع",
          "ممكن تسكبون البارت الثامن، والباقي كله معكم. بارت ١٢ نادر جدًا يجي لكن شوفوه احتياط.\n\nلا تشيلون هم التشابتر هذا، أسئلته جدًا واضحة بالفاينلز.",
        ),
        gather("Final", /^Chapter 7 \|/, "تجميعات التشابتر السابع"),
        { h: "إذا عندكم مشاكل بالتشابترات القديمة" },
        {
          t: "ملخص كل تشابتر",
          k: "lessons",
          pick: [1, 2, 3, 4, 5].map((n): Pick => [n, EXPLAIN, /ملخص/]),
        },
        {
          t: "تتوريال أحمد، جزئية كتابة الكود",
          k: "lessons",
          pick: [1, 2, 3, 4].map((n): Pick => [n, AHMED]),
        },
        { h: "آخر شيء" },
        past("Final", "الفاينلز السابقة", "تتدربون عليها وتشوفون توزيع الأسئلة، وكل أسئلتها مشروحة أصلًا."),
      ],
    },
  },
};

const words = (s: string) => s.match(/[\p{L}\p{N}]+/gu) ?? [];
const plain = (t: string) => t.replace(/\s+/g, " ").trim();

export async function applyPlans() {
  const K = "plansV2";
  if ((await db.select().from(settings).where(eq(settings.key, K)))[0]) return;
  const kept: string[] = [],
    old: unknown[] = []; // النص السابق محفوظ لو احتجنا نرجعه
  await db.transaction(async (tx) => {
    for (const [slug, plans] of Object.entries(PLANS)) {
      const [c] = await tx.select().from(courses).where(eq(courses.slug, slug));
      if (!c) continue;
      const [secs, all, fs, own] = await Promise.all([
        tx.select().from(sections).where(eq(sections.courseId, c.id)).orderBy(asc(sections.position)),
        tx.select().from(items).where(eq(items.courseId, c.id)).orderBy(asc(items.position)),
        tx
          .select({ id: folders.id, name: folders.name, position: folders.position })
          .from(folders)
          .innerJoin(sections, eq(sections.id, folders.sectionId))
          .where(eq(sections.courseId, c.id)),
        tx.select().from(studyPlans).where(eq(studyPlans.courseId, c.id)),
      ]);
      const find = ([sec, folder, title]: Pick) => {
        const s = secs.find((x) =>
          typeof sec === "number" ? x.kind === "chapter" && x.number === sec : x.title === sec,
        );
        if (!s) return [];
        return all
          .filter((i) => {
            const f = fs.find((y) => y.id === i.folderId);
            return (
              i.sectionId === s.id &&
              i.status !== "draft" &&
              i.type !== "survey" &&
              (!folder || (!!f && folder.test(f.name.trim()))) &&
              (!title || title.test(plain(i.title)))
            );
          })
          .map((i) => i.id);
      };
      for (const [name, spec] of Object.entries(plans)) {
        const s = secs.find((x) => x.title === name && x.kind === "exams"),
          p = s && own.find((x) => x.sectionId === s.id);
        if (!s) continue;
        // عدّلها أحمد؟ فيها كلمة ما هي من نصها الأساسي ولا من تقسيمنا السابق: نتركها له
        const e = Object.values(DATA)
          .flatMap((d) => d.exams)
          .filter((x) => x.title === name && !!x.plan)
          .map((x) => x.plan!)
          .join("\n");
        const known = new Set(
          words(
            `${e} ${spec.body} ${spec.steps.map((x) => ("h" in x ? x.h : `${x.t} ${x.text ?? ""}`)).join(" ")} المرحلة الأولى الثانية ثم التشابترز التدريب على الاختبار ابدأ فيه قبل غيره أغلب أسئلة إكمال الكود تجي هذا فأعطه وقته وبعدها شوفوا الحل إذا وقتك اكسرسايز الجزء الدرجة عن`,
          ),
        );
        if (p) {
          const now = [p.body, ...p.steps.flatMap((x) => [x.title, x.text])].join(" "),
            odd = words(now).filter((w) => !known.has(w));
          if (odd.length || p.steps.some((x) => x.kind)) {
            kept.push(`${c.name}: ${p.title} (${odd.slice(0, 5).join("، ") || "من المحرر الجديد"})`);
            continue;
          }
        }
        if (p) old.push({ id: p.id, body: p.body, steps: p.steps, itemIds: p.itemIds });
        const steps = spec.steps.flatMap((x, i): PlanStep[] => {
          const k = `v2-${i}`;
          if ("h" in x) return [{ kind: "head", k, title: x.h, text: "", itemIds: [] }];
          const ids = [...new Set((x.pick ?? []).flatMap(find))].slice(0, 60);
          return [
            {
              kind: ids.length || !x.pick ? (x.k ?? "lessons") : "task",
              k,
              title: x.t,
              text: x.text ?? "",
              itemIds: ids,
            },
          ];
        });
        if (p)
          await tx
            .update(studyPlans)
            .set({ body: spec.body, steps, itemIds: [] })
            .where(eq(studyPlans.id, p.id));
        else
          await tx
            .insert(studyPlans)
            .values({ courseId: c.id, sectionId: s.id, title: `خطة ${name}`, body: spec.body, steps });
      }
    }
    await tx.insert(settings).values({ key: K, value: { kept, old } });
  });
  if (kept.length) console.log("خطط ما لمسناها لأن أحمد عدّلها:", kept.join(" | "));
}
