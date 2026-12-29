/** يطبّق هيكل القنوات على المواد مرة وحدة. يضيف الناقص فقط: ما يحذف محتوى ولا يغيّر عنوانًا عدّله المدير. */
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import {
  courses,
  db,
  examDates,
  folders,
  items,
  bankExams,
  pastExams,
  sections,
  settings,
  studyPlans,
  type Tx,
} from "../src/db";
import { EXAM_FOLDERS, EXAM_KINDS } from "../src/lib/labels";
import type { Faq, Legal, Site } from "../src/lib/settings";
import { DATA, type Exam, type Row } from "./structure-data";
import { ABOUT_SHORT, BIO, LEGAL, TEACHER } from "./texts";

const KEY = "channelStructure",
  OLD_PRICE = 19900,
  PRICE = 20000,
  GROUP = 15000;
export async function applyStructure() {
  if ((await db.select().from(settings).where(eq(settings.key, KEY)))[0]) return;
  await db.transaction(async (tx) => {
    for (const [slug, d] of Object.entries(DATA)) {
      const [c] = await tx.select().from(courses).where(eq(courses.slug, slug));
      if (!c) continue;
      await tx
        .update(courses)
        .set({
          ...(c.price === OLD_PRICE && { price: PRICE }),
          ...(c.groupPrice === null && { groupPrice: GROUP }),
        })
        .where(eq(courses.id, c.id));
      const secs = await tx
        .select()
        .from(sections)
        .where(eq(sections.courseId, c.id))
        .orderBy(asc(sections.position));
      const have = new Set(
        (await tx.select({ t: items.title }).from(items).where(eq(items.courseId, c.id))).map((x) => x.t),
      );
      const add = async (
        sectionId: string,
        folderId: string | null,
        rows: Row[],
        pos: number,
        free = false,
      ) => {
        const list = rows.filter((r) => !have.has(r.title));
        if (list.length)
          await tx.insert(items).values(
            list.map((r, i) => ({
              courseId: c.id,
              sectionId,
              folderId,
              type: r.t,
              title: r.title,
              note: r.note ?? "",
              badge: r.badge ?? null,
              body: r.body ?? "",
              status: r.draft ? ("draft" as const) : ("soon" as const),
              isFree: free,
              position: pos + i,
            })),
          );
        return pos + rows.length;
      };
      const start = secs.find((s) => s.kind === "start"),
        order: string[] = start ? [start.id] : [];
      if (start) await add(start.id, null, d.start, 100);
      for (const ch of d.chapters) {
        let s = secs.find((x) => x.kind === "chapter" && x.number === ch.n);
        const title = `Chapter ${ch.n} | ${ch.title}`;
        if (!s)
          [s] = await tx
            .insert(sections)
            .values({ courseId: c.id, kind: "chapter", number: ch.n, title })
            .returning();
        else if (ch.old && s.title === `Chapter ${ch.n} | ${ch.old}`)
          await tx.update(sections).set({ title }).where(eq(sections.id, s.id));
        order.push(s.id);
        const fs = await tx
          .select()
          .from(folders)
          .where(eq(folders.sectionId, s.id))
          .orderBy(asc(folders.position));
        const third = ["التيوتوريال", "التتوريال"],
          ren: Record<string, string> = {
            اللاب: "اللابات",
            ...Object.fromEntries(third.map((k) => [k, d.third])),
          };
        for (const f of fs)
          if (ren[f.name]) {
            f.name = ren[f.name];
            await tx.update(folders).set({ name: f.name }).where(eq(folders.id, f.id));
          }
        let pos = 100,
          fp = fs.length;
        for (const [name, rows] of Object.entries(ch.folders)) {
          const f =
            fs.find((x) => x.name === name) ??
            (await tx.insert(folders).values({ sectionId: s.id, name, position: fp++ }).returning())[0];
          pos = await add(s.id, f.id, rows, pos, ch.n <= 2);
        }
        // مجلدات القالب اللي ما لها محتوى في هذا التشابتر
        for (const f of fs)
          if (
            !ch.folders[f.name] &&
            [d.third, "اللابات"].includes(f.name) &&
            !(await tx.select({ id: items.id }).from(items).where(eq(items.folderId, f.id)).limit(1)).length
          )
            await tx.delete(folders).where(eq(folders.id, f.id));
      }
      for (const s of secs.filter((x) => x.kind === "chapter" && !order.includes(x.id))) order.push(s.id);
      const bank = secs.filter((s) => s.kind === "exams");
      for (const e of d.exams) {
        const s =
          bank.find((x) => x.title === e.title) ??
          (
            await tx.insert(sections).values({ courseId: c.id, kind: "exams", title: e.title }).returning()
          )[0];
        order.push(s.id);
        const fs = await tx
          .insert(folders)
          .values(EXAM_FOLDERS.map((name, position) => ({ sectionId: s.id, name, position })))
          .returning();
        const kind = EXAM_KINDS.find((k) => k === e.title)!;
        // الاختبارات المضافة من قبل في «بنك الاختبارات» تنتقل لقسمها
        const old = bank.length
          ? await tx
              .select({ id: items.id })
              .from(items)
              .innerJoin(pastExams, eq(pastExams.itemId, items.id))
              .where(
                and(
                  inArray(
                    items.sectionId,
                    bank.map((b) => b.id),
                  ),
                  isNull(items.folderId),
                  eq(pastExams.kind, kind),
                ),
              )
          : [];
        if (old.length)
          await tx
            .update(items)
            .set({ sectionId: s.id, folderId: fs[1].id })
            .where(
              inArray(
                items.id,
                old.map((x) => x.id),
              ),
            );
        let pos = await add(s.id, fs[0].id, e.drills ?? [], 0);
        const packs = async (list: Exam[], folderId: string) => {
          for (const x of list)
            if (!have.has(x.title)) {
              const [i] = await tx
                .insert(items)
                .values({
                  courseId: c.id,
                  sectionId: s.id,
                  folderId,
                  type: "exam",
                  title: x.title,
                  status: "soon",
                  badge: x.badge ?? null,
                  note: x.note ?? "",
                  position: 200 + pos++,
                })
                .returning();
              await tx.insert(pastExams).values({
                itemId: i.id,
                kind: EXAM_KINDS.find((k) => x.title.startsWith(k)) ?? kind,
                termLabel: x.term ?? "",
                chapters: x.ch ?? [],
                minutes: x.min ?? null,
              });
            }
        };
        await packs(e.past ?? [], fs[1].id);
        await packs(e.mock ?? [], fs[2].id);
        for (const [k, l] of [e.drills, [...old, ...(e.past ?? [])], e.mock].entries())
          if (!l?.length) await tx.delete(folders).where(eq(folders.id, fs[k].id));
        if (e.plan)
          await tx
            .insert(studyPlans)
            .values({
              courseId: c.id,
              sectionId: s.id,
              title: `خطة ${e.title}`,
              body: e.plan.replace(/^خطة[^\n]*:\n+/, ""),
            })
            .onConflictDoNothing();
      }
      for (const b of bank)
        if (!order.includes(b.id)) {
          if (await empty(tx, b.id)) await tx.delete(sections).where(eq(sections.id, b.id));
          else order.push(b.id);
        }
      for (const x of d.extra) {
        const s =
          secs.find((y) => y.title === x.title) ??
          (
            await tx
              .insert(sections)
              .values({ courseId: c.id, kind: "tutorials", title: x.title })
              .returning()
          )[0];
        order.push(s.id);
        await add(s.id, null, x.rows ?? [], 0);
      }
      for (const t of secs.filter((s) => s.kind === "tutorials" && !order.includes(s.id))) {
        if (await empty(tx, t.id)) await tx.delete(sections).where(eq(sections.id, t.id));
        else order.push(t.id);
      }
      order.push(...secs.filter((s) => s.kind === "end").map((s) => s.id));
      for (const [position, id] of order.entries())
        await tx.update(sections).set({ position }).where(eq(sections.id, id));
    }
    const [f] = await tx.select().from(settings).where(eq(settings.key, "faq")),
      faq = (f?.value ?? []) as Faq;
    if (f && !faq.some((x) => x.q.includes("مجموع")))
      await tx
        .update(settings)
        .set({
          value: [
            ...faq,
            {
              q: "فيه سعر للمجموعات؟",
              a: "نعم. إذا كنتم 5 أشخاص أو أكثر يصير الاشتراك 150 ر.س للشخص. تواصلوا معنا ونعطيكم كوبون المجموعة.",
            },
          ],
        })
        .where(eq(settings.key, "faq"));
    await tx.insert(settings).values({ key: KEY, value: 1 });
  });
  console.log("انطبق هيكل القنوات على المواد");
}
const empty = async (tx: Tx, sectionId: string) =>
  !(await tx.select({ id: items.id }).from(items).where(eq(items.sectionId, sectionId)).limit(1)).length &&
  !(await tx.select({ id: folders.id }).from(folders).where(eq(folders.sectionId, sectionId)).limit(1))
    .length;

/** تعديلات صغيرة بعد إضافة المجموعات التلقائية وأسئلة الدروس (مرة وحدة) */
export async function applyTweaks() {
  const K = "tweaksGroupsAsk";
  if ((await db.select().from(settings).where(eq(settings.key, K)))[0]) return;
  await db.transaction(async (tx) => {
    const [f] = await tx.select().from(settings).where(eq(settings.key, "faq"));
    if (f)
      await tx
        .update(settings)
        .set({
          value: (f.value as Faq).map((x) =>
            x.a.includes("كوبون المجموعة")
              ? {
                  ...x,
                  a: "نعم. إذا كنتم 5 أشخاص أو أكثر يصير الاشتراك 150 ر.س للشخص. واحد ينشئ رابط المجموعة من صفحة المادة ويرسله لزملائه، وكل واحد يدفع لنفسه. تنفتح المادة للكل أول ما يكتمل عدد اللي دفعوا.",
                }
              : x,
          ),
        })
        .where(eq(settings.key, "faq"));
    const ask = process.env.ASK_WHATSAPP?.trim();
    const [s] = await tx.select().from(settings).where(eq(settings.key, "site")),
      site = (s?.value ?? {}) as Partial<Site>;
    if (ask && /^9665\d{8}$/.test(ask) && !site.askWhatsapp)
      await tx
        .insert(settings)
        .values({ key: "site", value: { ...site, askWhatsapp: ask } })
        .onConflictDoUpdate({ target: settings.key, set: { value: { ...site, askWhatsapp: ask } } });
    await tx.insert(settings).values({ key: K, value: 1 });
  });
}

/** النبذة والسياسات (مرة وحدة). ما يلمس نص كتبه المدير أو سياسة اعتمدها */
export async function applyTexts() {
  const K = "textsV2";
  if ((await db.select().from(settings).where(eq(settings.key, K)))[0]) return;
  await db.transaction(async (tx) => {
    const get = async <T>(key: string) =>
      (await tx.select().from(settings).where(eq(settings.key, key)))[0]?.value as T | undefined;
    const put = (key: string, value: unknown) =>
      tx.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
    const site = (await get<Partial<Site>>("site")) ?? {},
      legal = await get<Legal>("legal"),
      faq = await get<Faq>("faq");
    await put("site", {
      ...site,
      teacher: site.teacher || TEACHER,
      bio: site.bio || BIO,
      aboutShort: site.aboutShort || ABOUT_SHORT,
    });
    if (!legal?.approved) await put("legal", LEGAL);
    if (faq)
      await put(
        "faq",
        faq.map((x) => ({ ...x, a: x.a.replace("ويرسله لربعه", "ويرسله لزملائه") })),
      );
    await put(K, 1);
  });
}

/** المدرس يكتب «الميد» مو «الميدترم» (مرة وحدة) */
export async function applyWords() {
  const K = "wordsMid";
  if ((await db.select().from(settings).where(eq(settings.key, K)))[0]) return;
  await db.execute(sql`update exam_dates set name = 'الميد' where name in ('ميدترم', 'ميد')`);
  await db.execute(
    sql`update exam_dates set name = replace(name, 'ميدترم', 'ميد') where name like '%ميدترم%'`,
  );
  await db.execute(
    sql`update study_plans set title = replace(title, 'ميدترم', 'ميد'), body = replace(body, 'ميدترم', 'ميد') where concat(title, body) like '%ميدترم%'`,
  );
  await db.execute(
    sql`update announcements set title = replace(title, 'ميدترم', 'ميد'), body = replace(body, 'ميدترم', 'ميد') where concat(title, body) like '%ميدترم%'`,
  );
  await db.insert(settings).values({ key: K, value: 1 });
}

/** العناوين اللي تجمع الأقسام صارت من المحتوى نفسه، والمدرس يعدلها ويضيف عليها (مرة وحدة) */
export async function applyHeads() {
  const K = "headsV1",
    NAME: Record<string, string> = { chapter: "التشابترز", exams: "الاختبارات", tutorials: "إضافي" };
  if ((await db.select().from(settings).where(eq(settings.key, K)))[0]) return;
  await db.transaction(async (tx) => {
    for (const c of await tx.select({ id: courses.id }).from(courses)) {
      const secs = await tx
        .select()
        .from(sections)
        .where(eq(sections.courseId, c.id))
        .orderBy(asc(sections.position));
      let p = 0,
        was = "";
      for (const s of secs) {
        if (NAME[s.kind] && s.kind !== was)
          await tx
            .insert(sections)
            .values({ courseId: c.id, kind: "head", title: NAME[s.kind], position: p++ });
        await tx.update(sections).set({ position: p++ }).where(eq(sections.id, s.id));
        was = s.kind;
      }
    }
    await tx.insert(settings).values({ key: K, value: 1 });
  });
}

/** أسعار اعتمدها المدير، وكلمة «مجموعة» بدل «زملاء» (مرة وحدة) */
export async function applyPrices() {
  const K = "pricesDec26";
  if ((await db.select().from(settings).where(eq(settings.key, K)))[0]) return;
  await db.transaction(async (tx) => {
    for (const [slug, price, groupPrice] of [
      ["java-1", 19900, 14900],
      ["java-2", 19900, 14900],
      ["java-3", 24900, 19900],
    ] as const)
      await tx.update(courses).set({ price, groupPrice, groupMin: 5 }).where(eq(courses.slug, slug));
    const [f] = await tx.select().from(settings).where(eq(settings.key, "faq"));
    if (f)
      await tx
        .update(settings)
        .set({
          value: (f.value as Faq).map((x) =>
            /أشخاص أو أكثر/.test(x.a)
              ? {
                  ...x,
                  a: "نعم. إذا كنتم مجموعة من 5 أشخاص يصير سعر Java 1 و Java 2 للشخص 149 ريال بدل 199، و Java 3 بـ 199 بدل 249. واحد ينشئ رابط المجموعة من صفحة المادة ويرسله للباقين، وكل واحد يدفع لنفسه. تنفتح المادة للكل أول ما يكتمل العدد.",
                }
              : x,
          ),
        })
        .where(eq(settings.key, "faq"));
    await tx.insert(settings).values({ key: K, value: 1 });
  });
}

/** خطة ميد Java 2 مقسّمة مراحل، بنفس كلام المدرس في القناة، كنموذج للخطط الكبيرة (مرة وحدة). ما تلمس خطة عدّلها */
export async function applyPlanModel() {
  const K = "planModelV1";
  if ((await db.select().from(settings).where(eq(settings.key, K)))[0]) return;
  await db.transaction(async (tx) => {
    const [c] = await tx.select().from(courses).where(eq(courses.slug, "java-2"));
    const [x] = c
      ? await tx
          .select({ p: studyPlans })
          .from(studyPlans)
          .innerJoin(sections, eq(sections.id, studyPlans.sectionId))
          .where(and(eq(studyPlans.courseId, c.id), eq(sections.title, "Midterm")))
      : [];
    if (x && !x.p.steps.length && x.p.body.startsWith("مبدئيًا شرح التشابتر")) {
      const all = await tx
        .select({ id: items.id, title: items.title, position: items.position })
        .from(items)
        .where(eq(items.courseId, c.id))
        .orderBy(asc(items.position));
      const plain = (t: string) => t.replace(/\s+/g, " ").trim(),
        pick = (...t: (string | RegExp)[]) => [
          ...new Set(
            t.flatMap((y) =>
              all
                .filter((i) => (typeof y === "string" ? plain(i.title) === y : y.test(plain(i.title))))
                .map((i) => i.id),
            ),
          ),
        ];
      const ch = (n: number, ex: number, more = "") => ({
        title: `Chapter ${n}`,
        text: `شرح التشابتر، ثم تتوريال أحمد ${n} (اكسرسايز ${ex})، ثم تجميعات التشابتر.${more}`,
        itemIds: pick(
          `Chapter ${n} | ملخص التشابتر`,
          `Tutorial ${n} | Exercise ${ex}`,
          new RegExp(`^Chapter ${n} \\| .*ورقة التجميعات`),
          new RegExp(`^Chapter ${n} \\| (MCQs|Output|Errors|Complete)`),
        ),
      });
      const past = all.filter((i) => /^Midterm \| الفصل/.test(plain(i.title))).map((i) => i.id),
        star = pick("Midterm | الفصل الأول 1447"),
        mock = pick(/^Midterm \| اختبار تجريبي/);
      const group = (title: string) => ({ title, text: "", itemIds: [] as string[] });
      const steps = [
        group("المرحلة الأولى: التشابترز"),
        ch(1, 1),
        ch(2, 1),
        ch(3, 2),
        ch(4, 1, "\n\nأغلب أسئلة إكمال الكود تجي على هذا التشابتر، فأعطه وقته."),
        group("المرحلة الثانية: التدريب على الاختبار"),
        { title: "ميد الفصل الأول 1447", text: "عليه علامة «مهم جدًا». ابدأ فيه قبل غيره.", itemIds: star },
        {
          title: "باقي الميدات",
          text: "تراجعونها عشان تتعودون على طريقة الأسئلة.",
          itemIds: past.filter((i) => !star.includes(i)),
        },
        {
          title: "الاختبارات التجريبية",
          text: "تحلونها على الورق خلال ساعة، وبعدها شوفوا الحل.",
          itemIds: mock,
        },
        group("إذا وقتك ضيق"),
        {
          title: "أهم التجميعات",
          text: "## Chapter 2\nالخيارات\n\n## Chapter 3\n- الخيارات من سؤال 14\n- الآوتبوت من سؤال 6\n- الإيرورز 11 و 13 و 14 و 15\n- سؤال الإكمال\n\n## Chapter 4\n- الخيارات من سؤال 23\n- الآوتبوت من سؤال 9\n- الإيرورز من سؤال 10\n- أسئلة الإكمال كاملة",
          itemIds: [] as string[],
        },
      ];
      const body =
        "شرح التشابتر والتتوريال إذا مذاكرينه من أول ما يحتاج تعيدونه.\n\n## توزيع الاختبار\n| الجزء | الدرجة |\n| 8 خيارات | 4 |\n| آوتبوت | 5 |\n| 4 إيرورز | 6 |\n| إكمال الكود | 5 |\n\nفي الإيرورز: نص درجة على تحديد الخطأ، ودرجة على التوضيح أو التصحيح.";
      await tx.update(studyPlans).set({ title: "خطة الميد", body, steps }).where(eq(studyPlans.id, x.p.id));
      // الموعد التجريبي كان مربوط بخطة تجريبية فيها 4 دروس بس: نربطه بالخطة الكاملة
      const [old] = await tx
        .select()
        .from(studyPlans)
        .where(
          and(
            eq(studyPlans.courseId, c.id),
            eq(studyPlans.title, "خطة المذاكرة لميد Java 2"),
            isNull(studyPlans.sectionId),
          ),
        );
      if (old && !old.steps.length && !old.body) {
        await tx.update(examDates).set({ planId: x.p.id }).where(eq(examDates.planId, old.id));
        await tx.delete(studyPlans).where(eq(studyPlans.id, old.id));
      }
    }
    await tx.insert(settings).values({ key: K, value: 1 });
  });
}

/** جواب «أقدر أحمّل الفيديوهات؟» قبل ما يصير فيه تحميل بدون نت. إذا أحمد عدّله بنفسه نتركه */
export async function applyFaqOffline() {
  const K = "faqOffline";
  if ((await db.select().from(settings).where(eq(settings.key, K)))[0]) return;
  await db.transaction(async (tx) => {
    const [f] = await tx.select().from(settings).where(eq(settings.key, "faq"));
    if (f)
      await tx
        .update(settings)
        .set({
          value: (f.value as Faq).map((x) =>
            x.a.trim() === "لا، المشاهدة داخل الموقع. ملفات PDF تقدر تحمّلها."
              ? {
                  ...x,
                  a: "نعم. من صفحة الفيديو، أو «حمّل المقاطع» في صفحة المادة. تنحفظ داخل الموقع على جهازك وتشوفها بدون نت لين ينتهي اشتراكك. وملفات PDF تنزل عندك عادي.",
                }
              : x,
          ),
        })
        .where(eq(settings.key, "faq"));
    await tx.insert(settings).values({ key: K, value: 1 });
  });
}

/** قسم «نبّهني» و«تواصل» في سياسة الخصوصية. إذا النص معتمد ما نلمسه */
export async function applyPrivacyInbox() {
  const K = "privacyInbox";
  if ((await db.select().from(settings).where(eq(settings.key, K)))[0]) return;
  await db.transaction(async (tx) => {
    const [l] = await tx.select().from(settings).where(eq(settings.key, "legal")),
      v = l?.value as Legal | undefined,
      at = "## اسمك على الملفات\n",
      head = "## «نبّهني إذا نزلت»",
      sec = LEGAL.privacy.slice(LEGAL.privacy.indexOf(head), LEGAL.privacy.indexOf(at));
    if (v && !v.approved && !v.privacy.includes(head) && v.privacy.includes(at))
      await tx
        .update(settings)
        .set({ value: { ...v, privacy: v.privacy.replace(at, sec + at) } })
        .where(eq(settings.key, "legal"));
    await tx.insert(settings).values({ key: K, value: 1 });
  });
}

/** التخصص وتذكير الصلاحية انشالوا من الموقع، فينشالون من سياسة الخصوصية. إذا النص معتمد ما نلمسه */
export async function applyPrivacyTrim() {
  const K = "privacyTrim2";
  if ((await db.select().from(settings).where(eq(settings.key, K)))[0]) return;
  await db.transaction(async (tx) => {
    const [l] = await tx.select().from(settings).where(eq(settings.key, "legal")),
      v = l?.value as Legal | undefined;
    if (v && !v.approved)
      await tx
        .update(settings)
        .set({
          value: {
            ...v,
            privacy: v.privacy
              .replace(
                "1. بيانات الحساب: الاسم والجوال والبريد، والتخصص إذا كتبته. الاسم والجوال والبريد إلزامية لإنشاء الحساب، والتخصص اختياري.",
                "1. بيانات الحساب: الاسم والجوال والبريد، وكلها إلزامية لإنشاء الحساب.",
              )
              .replace(
                "وطريقة عرض صفحة الدرس. ما نستخدم",
                "وطريقة عرض صفحة الدرس، والفترة اللي اخترتها في خطة المذاكرة. ما نستخدم",
              )
              .replace(
                "المحتوى الجديد وقرب انتهاء الصلاحية، وتقدر توقفها",
                "المحتوى الجديد والإعلانات، وتقدر توقفها",
              ),
          },
        })
        .where(eq(settings.key, "legal"));
    await tx.insert(settings).values({ key: K, value: 1 });
  });
}

/** صرنا نحفظ نظام الجهاز ومتصفحه، فينكتب في سياسة الخصوصية. إذا النص معتمد ما نلمسه */
export async function applyPrivacyDevice() {
  const K = "privacyDevice";
  if ((await db.select().from(settings).where(eq(settings.key, K)))[0]) return;
  await db.transaction(async (tx) => {
    const [r] = await tx.select().from(settings).where(eq(settings.key, "legal")),
      v = r?.value as { approved?: boolean; privacy: string } | undefined;
    if (v && !v.approved)
      await tx
        .update(settings)
        .set({
          value: {
            ...v,
            privacy: v.privacy.replace(
              "نوع الجهاز وعنوان IP والمدينة",
              "نوع الجهاز ونظامه ومتصفحه، وعنوان IP، والمدينة",
            ),
          },
        })
        .where(eq(settings.key, "legal"));
    await tx.insert(settings).values({ key: K, value: 1 });
  });
}

/** الخطة صارت وحدة بدون فترات، فما عاد نحفظ اختيار */
export async function applyPrivacyPlan() {
  const K = "privacyPlan";
  if ((await db.select().from(settings).where(eq(settings.key, K)))[0]) return;
  await db.transaction(async (tx) => {
    const [r] = await tx.select().from(settings).where(eq(settings.key, "legal")),
      v = r?.value as { approved?: boolean; privacy: string } | undefined;
    if (v && !v.approved)
      await tx
        .update(settings)
        .set({ value: { ...v, privacy: v.privacy.replace("، والفترة اللي اخترتها في خطة المذاكرة", "") } })
        .where(eq(settings.key, "legal"));
    await tx.insert(settings).values({ key: K, value: 1 });
  });
}

/** يربط الاختبارات الكاملة في البنك بحزمها (ورقتها وفيديوهاتها) أول مرة. وبعدها أحمد يربطها من لوحة التحكم */
export async function applyExamLinks() {
  const K = "examLinks";
  if ((await db.select().from(settings).where(eq(settings.key, K)))[0]) return;
  const TERM = ["", "الأول", "الثاني", "الثالث"];
  await db.transaction(async (tx) => {
    const packs = await tx
      .select({ id: items.id, courseId: items.courseId, title: items.title, e: pastExams })
      .from(pastExams)
      .innerJoin(items, eq(items.id, pastExams.itemId));
    for (const b of await tx.select().from(bankExams)) {
      const past = /^f([123])-(\d{4})$/.exec(b.ref ?? ""),
        mock = /^m(\d)$/.exec(b.ref ?? "");
      const l = packs.filter(
        (p) =>
          p.courseId === b.courseId &&
          p.e.kind === "Final" &&
          !p.e.bankExamId &&
          (past
            ? !p.e.minutes && p.e.termLabel === `الفصل ${TERM[+past[1]]} ${past[2]}`
            : !!mock && !!p.e.minutes && new RegExp(`Mock ${mock[1]}$`).test(p.title)),
      );
      // أكثر من واحد ينطبق: نتركه لأحمد
      if (l.length === 1)
        await tx.update(pastExams).set({ bankExamId: b.id }).where(eq(pastExams.itemId, l[0].id));
    }
    await tx.insert(settings).values({ key: K, value: 1 });
  });
}
