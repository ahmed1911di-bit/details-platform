/** هيكل المواد كما هو في قنوات أحمد: نفس الأقسام والعناوين والخطط والملاحظات. العناصر تنزل «قريبًا» لين ينرفع ملفها. */
import type { Badge } from "../src/lib/labels";
type T = "video" | "pdf" | "text";
export type Row = {
  t: T;
  title: string;
  note?: string;
  badge?: Badge;
  body?: string;
  draft?: boolean;
  free?: boolean;
};
export type Exam = {
  title: string;
  term?: string;
  ch?: number[];
  min?: number;
  badge?: Badge;
  note?: string;
};
export type ExamSec = { title: string; plan: string; drills?: Row[]; past?: Exam[]; mock?: Exam[] };
export type CourseData = {
  start: Row[];
  chapters: { n: number; title: string; old?: string; folders: Record<string, Row[]> }[];
  third: string;
  exams: ExamSec[];
  extra: { title: string; folders?: Record<string, Row[]>; rows?: Row[] }[];
};
const v = (title: string, note = "", badge?: Badge): Row => ({ t: "video", title, note, badge });
const p = (title: string, note = "", badge?: Badge): Row => ({ t: "pdf", title, note, badge });
/** أجزاء التشابتر: Chapter 5 ( Part 2 ) | Try-Catch */
const parts = (n: number, list: (string | [string, string, Badge?])[]) =>
  list.map((x, i) => {
    const [t, note, b] = typeof x === "string" ? [x, "", undefined] : x;
    return v(`Chapter ${n} ( Part ${i + 1} ) | ${t}`, note, b);
  });
const lab = (n: number, videos: (string | [string, string])[], solution = true) => [
  p(`Lab ${n} | ورقة اللاب`),
  ...videos.map((x) =>
    typeof x === "string" ? v(`Lab ${n}${x && ` | ${x}`}`) : v(`Lab ${n} | ${x[0]}`, x[1]),
  ),
  ...(solution ? [p(`Lab ${n} | الحل`)] : []),
];
const EXPLAIN = "شرح التشابتر",
  LABS = "اللابات",
  AHMED = "تتوريال أحمد",
  MORE = "تدريبات إضافية",
  BOOK = "تتوريال المنهج",
  EVAL = "ايڤالويشن";
const drill = (n: number | string, name: string, videos: (string | [string, string])[]) => [
  p(`Chapter ${n} | ${name} ( ورقة التجميعات )`),
  ...videos.map((x) =>
    typeof x === "string" ? v(`Chapter ${n} | ${x}`) : v(`Chapter ${n} | ${x[0]}`, x[1]),
  ),
  p(`Chapter ${n} | ${name} ( مع الحل )`),
];
const tut = (n: number, ex: (string | [string, string, Badge?])[]) => [
  p(`Tutorial ${n} | الأسئلة`),
  ...ex.map((x) =>
    typeof x === "string" ? v(`Tutorial ${n} | ${x}`) : v(`Tutorial ${n} | ${x[0]}`, x[1], x[2]),
  ),
  p(`Tutorial ${n} | الحل ( Answer Key )`),
];

export const DATA: Record<string, CourseData> = {
  "java-1": {
    third: MORE,
    start: [
      {
        t: "text",
        title: "كيف تذاكر المادة؟ ابدأ من هنا",
        draft: true,
        body: `المقرر عبارة عن ١٠ تشابترز و ١٣ لاب، وينقسم إلى قسمين نظري وعملي. بالنظري يشرحون لكم المفاهيم على أكواد مكتوبة، وبالعملي تطبقون اللي أخذتوه على اكسرسايز بالمعمل.

شلون تذاكرون للمادة؟
بعد ما تخلصون كل تشابتر تراجعون كل اللي تعلمتوه، وهالخطوة تمثل ١٠٪ من الإتقان. بعدها تحاولون تحلون لابات التشابتر بأنفسكم.
إذا كان صعب عليكم ترجعون لشرح اللاب، لكن لا تكتفون بالمشاهدة: شوفوا الشرح كامل، ثم افتحوا اللاب وحلوه سؤال سؤال بأنفسكم. لا تحلون كل سؤال بعد شرحه على طول، لأن هالشيء نسخ ولصق من الذاكرة القصيرة.
اللابات ما تغطي أفكار كثيرة، فلابد تتدربون من التدريبات الإضافية، وبعدها التجميعات.

توزيع الدرجات:
النظري ٧٥: ميدين كل واحد من ١٥، وكويز من ٥، وفاينل من ٤٠
العملي ٢٥: اختبارين كل واحد من ١٠، والـ ٥ الباقية تقييم ( ايڤالويشن ) تختلف آليته من دكتور لدكتور

ليش التجميعات مفصولة لكل تشابتر؟
لأن توزيع المادة دايم يتغير، فما فيه ميدات تغطي نفس الجزئية اللي عندكم بالضبط. جمعت لكم أسئلة كل تشابتر من كل مكان.

لا تهملون المادة وتعاملونها زي المواد الثانية. الجافا يبي لها ممارسة وتدريب بشكل مستمر، وبتعدونها بأحسن قريدات إن شاء الله.`,
      },
      v("كيف تحمّل NetBeans أو Eclipse؟"),
      v("كيف تلقى ملفاتك وتسلّمها"),
      v("كيف تسلّم ملفاتك بالمعمل"),
      v("كيف تحذف الكومنتس اللي بكل كلاس"),
    ],
    chapters: [
      {
        n: 1,
        title: "Introduction to Java",
        folders: { [EXPLAIN]: [v("Chapter 1 | شرح التشابتر")], [LABS]: lab(0, [""], false) },
      },
      {
        n: 2,
        title: "Elementary Programming",
        old: "Variables and Operators",
        folders: {
          [EXPLAIN]: parts(2, [
            "Integer & Double",
            "String, Character & Boolean",
            "Printing Output",
            "Identifiers & Variables",
            "Circle Area Example",
            "Reading Input Using Scanner",
            "Constants & Naming Conventions",
            "Numerical Data Types",
            "Numeric Operators",
            "Number Literals",
            "Arithmetic Expressions & Operator Precedence",
            "Augmented Assignment Operators",
            "Increment & Decrement Operators",
            "Numeric Type Conversion & Type Casting",
            "Software Development Process",
            "Common Errors",
          ]),
          [LABS]: [
            ...lab(
              1,
              ["Ex1 & Ex2", "Ex3 & Ex4", ["Printf & Ex5 & Ex6", "فكرة Printf خارج السلايدات لكن مهمة"]],
              false,
            ),
            ...lab(2, ["Ex1 & Ex2", "Ex3 & Ex4"]),
          ],
        },
      },
      {
        n: 3,
        title: "Selections",
        old: "Selection Statements",
        folders: {
          [EXPLAIN]: parts(3, [
            "Boolean Type & Operators",
            "One-Way if Statement",
            "if Statement with Braces { }",
            "Simple if Example",
            "The if-else Statement",
            "Multiple if-else Statement",
            "Nested if Statements",
            "The Semicolon Mistake (;)",
            "Boolean Variables in Conditions",
            "BMI Program",
            "Logical Operators",
            "&& vs & and || vs |",
            "The switch Statements",
            "Conditional (Ternary) Operators",
          ]),
          [LABS]: [
            ...lab(3, [
              "Part 1",
              "Part 2",
              ["Part 3", "حل الاكسرسايز الأخير بطريقة مختلفة. شوفوا البارت اللي قبل عشان تفهمون التغيير"],
            ]),
            ...lab(4, ["Part 1", "Part 2"]),
          ],
        },
      },
      {
        n: 4,
        title: "Loops",
        folders: {
          [EXPLAIN]: [
            ...parts(4, [
              "Introduction to Loops & Types of Repetition Control",
              "Types of Loops",
              "Logic Error!",
              ["Slides & Examples from Slides", "اللي ما عنده وقت يتجاهل هالبارت", "skip"],
              "Nested Loops",
              "Break & Continue",
            ]),
            v("Chapter 4 | Finding the Greatest Common Divisor ( GCD )", "", "must"),
            v("Chapter 4 | Predicting the Future Tuition", "", "must"),
            v(
              "Chapter 4 | Displaying Prime Numbers",
              "تابعوا إلى الدقيقة 9:14، الجزئية اللي بعدها تعقيدية شوي",
              "must",
            ),
          ],
          [LABS]: [
            ...lab(5, [["Part 1", "الأسئلة من 4 إلى 6 تنشرح مع التشابتر السادس لأنها مرتبطة فيه"]]),
            ...lab(6, ["Part 1", ["Part 2 | Exercise 4", "السؤال الخامس ينشرح مع التشابتر السادس"]]),
          ],
        },
      },
      {
        n: 5,
        title: "Methods",
        folders: {
          [EXPLAIN]: parts(5, [
            "Introduction to Methods",
            "Method Parameters",
            "Void & Non-void Methods",
            "Maximum Number Example",
            "Grades Example",
            "Trace Call Stack",
            "Pass by Value",
            "Method Overloading & Variable Scope",
          ]),
          [LABS]: lab(7, ["Part 1", "Part 2", "Part 3"]),
        },
      },
      {
        n: 6,
        title: "Math Functions, Characters, and Strings",
        old: "Arrays",
        folders: {
          [EXPLAIN]: [
            ...parts(6, [
              "Mathematical Functions",
              "Math Methods ( min, max, abs, random )",
              "Character Data Type",
              "Comparing Characters & Character Class Methods",
              "The String Type & Simple Methods for String",
              "Comparing Strings",
              "Substring & IndexOf",
              "Converting Strings & Printf",
            ]),
            p("Chapter 6 | ملخص التشابتر"),
            v("Chapter 6 | مراجعة سريعة على الملخص", "", "must"),
          ],
          [LABS]: [
            ...lab(8, ["Part 1", "Part 2", "Part 3 ( Homework )"]),
            v("Lab 5 | Part 2 ( تكملة )"),
            v("Lab 5 | Part 3 ( تكملة )"),
            p("Lab 5 | حل التكملة"),
            v("Lab 6 | Part 3 | Exercise 5 ( تكملة )"),
            p("Lab 6 | حل التكملة"),
          ],
        },
      },
      {
        n: 7,
        title: "Single-Dimensional Arrays",
        old: "Processing Arrays",
        folders: {
          [EXPLAIN]: parts(7, [
            "Introduction to Arrays",
            "Array Declaration & Initialization",
            "Processing Arrays (Input, Output, Sum, Max)",
            "Array Shifting",
            "Copying Arrays",
            "Passing Arrays to Methods",
            "Reverse Array & Methods with Arrays",
            "Searching in Arrays",
            "Printing Arrays (toString Method)",
          ]),
          [LABS]: [...lab(9, ["Part 1", "Part 2"]), ...lab(10, ["Part 1", "Part 2", "Part 3", "Part 4"])],
          [MORE]: [
            p(
              "Dynamic Grade Analysis | السؤال",
              "سؤال مركب وفيه أكثر من فكرة، لكنه بيفيدكم بشكل كبير للتدريب وفهم الأفكار",
            ),
            v("Dynamic Grade Analysis | الشرح"),
          ],
        },
      },
      {
        n: 8,
        title: "Multidimensional Arrays",
        folders: {
          [EXPLAIN]: parts(8, [
            "Multidimensional Arrays",
            "Initialize & Print Arrays",
            "Sum of Elements, Rows & Columns",
          ]),
          [LABS]: lab(11, ["Part 1", "Part 2", "Part 3"]),
          [MORE]: [
            p(
              "Chapter 8 | سؤالين كتابة كود",
              "سؤالين خفيفة للتدريب. اللي يواجه مشكلة بالحل يرجع لشرح التشابتر",
            ),
          ],
        },
      },
      {
        n: 9,
        title: "Recursion",
        folders: {
          [EXPLAIN]: [v("Chapter 9 | Introduction to Recursion"), v("Chapter 9 | Recursion Tracing")],
          [LABS]: lab(12, ["Part 1", "Part 2"]),
        },
      },
      {
        n: 10,
        title: "Files",
        folders: {
          [EXPLAIN]: parts(10, [
            "Writing to Files",
            "Reading From Files",
            "Reading and Writing Example",
            "Summary",
          ]),
          [LABS]: lab(13, ["Question 1", "Question 2"]),
          [MORE]: [v("Chapter 10 | كيف ممكن يجي ككتابة كود؟", "غير مهم، للاحتياط", "optional")],
        },
      },
    ],
    exams: [
      {
        title: "Quiz",
        plan: `خطة الكويز:
- مراجعة تشابتر 2 مع اللاب
- مراجعة تشابتر 3 مع اللاب
- التجميعات اللي تحت

عن التجميعات:
أغلبها أسئلة آوتبوت وإيرورز وبعض المفاهيم البسيطة اللي ممكن تجي كخيارات.
كتابة الكود نادر تجي بالكويز الأول، فتقدرون تكتفون مبدئيًا بأسئلة اللابات.
كل مقطع فيه جدول زمني على أرقام الصفحات، فإذا تبي شرح سؤال معين خذ رقم صفحته وروح لوقته بالمقطع.`,
        drills: [
          ...drill(2, "Output & Error", ["Output & Error ( تجميعات )"]),
          ...drill(3, "Output & Error", [
            "Output & Error ( تجميعات ) - Part 1",
            "Output & Error ( تجميعات ) - Part 2",
            [
              "Output & Error ( تجميعات ) - Part 3",
              "سؤال 41: argv ما تُعتبر إيرور، وعادي يكتب أي كلمة مو شرط args",
            ],
          ]),
          p("Chapter 2 & 3 | أسئلة إضافية"),
        ],
        past: [
          {
            title: "Quiz | الفصل الثاني 1447",
            term: "الفصل الثاني 1447",
            ch: [2, 3],
            note: "كويزات الترم الماضي. اختبر مستواك فيها إذا خلصت التجميعات",
          },
        ],
      },
      {
        title: "Lab Exam 1",
        plan: `خطة الاختبار العملي الأول:

Chapter 1:
تفهمون التشابتر بشكل سريع لأنه يعطيكم مقدمة عن البرمجة

Chapter 2:
تذاكرون التشابتر كامل مع اللابات التابعة له

Chapter 3:
تذاكرون التشابتر كامل مع اللابات التابعة له

بعد ما تتقنون التشابترز واللابات تدخلون على الاختبارات السابقة. شوفوا شرح الاختبار الأول، ولابد تعيدون تطبقون كل شيء بعد ما ينتهي المقطع. ثم حاولوا تحلون الملف الثاني بأنفسكم، ولو ما عرفتوا شوفوا الشرح كامل ثم أعيدوا الحل.

قسموا السؤال إلى ٣ أجزاء:
1- Input
أي سؤال يطلب من اليوزر يدخل بعض القيم. استنتجوها من السؤال أو من الآوتبوت، واطبعوا رسالة لليوزر ثم خلوه يدخل القيمة.
2- Calculations
افهموا السؤال عن وش: خصم، مبالغ، نسب، أسعار. وشوفوا العلاقة بين القيم المدخلة والقيم النهائية.
3- Output
حاولوا تطلعون بآوتبوت مقارب للاكزامبلز. حتى لو ما عرفتوا تحلون السؤال كامل، قلدوا الآوتبوت.

أي شيء بتكتبونه بتأخذون عليه درجة: تعريف السكانر، جمل الطباعة، تعريف المتغيرات. لا تهملون أي شيء.`,
        drills: [
          p("Lab Exam 1 | ٦ أسئلة للتدريب", "مقاربة لأفكار الاختبارات السابقة. اللي يخلص منها يتدرب عليها"),
          v("Lab Exam 1 | حل أسئلة التدريب - Part 1"),
          v("Lab Exam 1 | حل أسئلة التدريب - Part 2"),
          p("Lab Exam 1 | أسئلة التدريب مع الحل"),
        ],
        past: [
          {
            title: "Lab Exam 1 | الفصل الثاني 1447",
            term: "الفصل الثاني 1447",
            ch: [2, 3],
            note: "فيه طريقة ثانية للحل بدل if داخل if",
          },
          { title: "Lab Exam 1 | الفصل الثالث 1446", term: "الفصل الثالث 1446", ch: [2, 3] },
          { title: "Lab Exam 1 | الفصل الثاني 1446", term: "الفصل الثاني 1446", ch: [2, 3] },
          { title: "Lab Exam 1 | الفصل الثاني 2018", term: "الفصل الثاني 2018", ch: [2, 3] },
        ],
      },
      {
        title: "Midterm",
        plan: `خطة الميد النظري:
جزئية الاختبار إلى تشابتر 6 لاب 8
أي تشابتر مذاكرينه من قبل وفاهمينه ما يحتاج تعيدون شرحه إلا إذا ناسيين

القسم الأول:

Chapter 2:
شرح التشابتر
Lab 1
Lab 2

Chapter 3:
شرح التشابتر
Lab 3
Lab 4

Chapter 4 ( Loops ):
شرح التشابتر
Lab 5 - معكم أول 3 أسئلة فقط
Lab 6 - معكم أول 4 أسئلة فقط
يُفضل تذاكرون الأمثلة الثلاثة بعد شرح التشابتر ( GCD , Tuition, Prime numbers )

بعدها تدخلون على التجميعات:
تشابتر 2 و 3 و 4 اوتبوت وإيرورز
تشابتر 4 كتابة كود

القسم الثاني:

Chapter 5:
شرح التشابتر
Lab 7

Chapter 6:
شرح التشابتر
مراجعة التشابتر ( مهم )
Lab 8
تكملة لاب 5 - آخر 3 اكسرسايز
تكملة لاب 6 - اكسرسايز 5

بعدها تدخلون على التجميعات:
تشابتر 5 و 6 اوتبوت وإيرورز
أسئلة إضافية على تشابتر 4 و 5 و 6
تشابتر 6 كتابة كود

آخر شيء الاختبارات التجريبية: اطبعوها، وسووا مؤقت ساعة ونص، وحلوها على الورق.`,
        drills: [
          ...drill(4, "Output & Error", [
            "( Part 1 ) MCQs & Output Questions",
            "( Part 2 ) Output Questions",
            "( Part 3 ) Nested Loops Output",
            "( Part 4 ) Nested Loops Output",
            "( Part 5 ) Finding Errors",
          ]),
          p("Chapter 4 | كتابة كود ( تجميعات )"),
          ...drill("5 & 6", "Output & Error", [
            "( Part 1 ) MCQs Questions",
            "( Part 2 ) Output Questions",
            "( Part 3 ) Finding Errors",
          ]),
          p("Chapter 4 - 6 | أسئلة إضافية"),
          p("Chapter 6 | كتابة كود ( تجميعات )"),
          v("مراجعة الميد | Part 1"),
          v("مراجعة الميد | Part 2"),
          v("مراجعة الميد | Part 3"),
          v("مراجعة الميد | Part 4"),
          p("مراجعة الميد | الملف"),
        ],
        past: [
          { title: "Midterm | الفصل الثاني 1447", term: "الفصل الثاني 1447", ch: [2, 3, 4], badge: "must" },
          { title: "Midterm | الفصل الأول 1448", term: "الفصل الأول 1448", ch: [2, 3, 4, 5, 6] },
          { title: "Midterm | ميد التجسير", term: "الفصل الأول 1448", ch: [2, 3, 4, 5, 6], badge: "bridge" },
        ],
        mock: [1, 2, 3].map((n) => ({ title: `Midterm | اختبار تجريبي ${n}`, ch: [2, 3, 4, 5, 6], min: 90 })),
      },
      {
        title: "Lab Exam 2",
        plan: `خطة الاختبار العملي الثاني:
جزئية الاختبار إلى تشابتر ٧، لاب ١٠
لازم تتقنون أول ٦ تشابترز اللي كانت معكم بالميد. إذا مذاكرين له زين ما يحتاج تعيدونه

بالإضافة إلى:

Chapter 7:
شرح التشابتر
Lab 9
Lab 10

بعد ما تخلصونه تدخلون بتجميعات الأكواد من البداية. المستوى يبدأ من الأسهل إلى الأصعب`,
        drills: [
          "Overtime",
          "Credit Card Validation",
          "Cellphone Store",
          "Salary System",
          "Emergency Room",
          "Riyadh Metro",
          "Coffee Tables Area",
          "Zakat Recipients",
        ].flatMap((t, i) => {
          const n = String(i + 4).padStart(2, "0");
          return [p(`${n} - ${t} | السؤال`), v(`${n} - ${t} | الشرح`)];
        }),
        past: [{ title: "Lab Exam 2 | الفصل الأول 1448", term: "الفصل الأول 1448", ch: [2, 3, 4, 5, 6, 7] }],
        mock: [1, 2, 3, 4].map((n) => ({ title: `Lab Exam 2 | اختبار تجريبي ${n}`, ch: [5, 6, 7], min: 60 })),
      },
      {
        title: "Makeup Lab",
        plan: "",
        past: [
          { title: "Makeup Lab | الفصل الثاني 1447", term: "الفصل الثاني 1447" },
          { title: "Makeup Lab | الفصل الأول 1447", term: "الفصل الأول 1447" },
        ],
        mock: [
          { title: "Makeup Lab | اختبار تجريبي 1", min: 60 },
          { title: "Makeup Lab | اختبار تجريبي 2", min: 60 },
        ],
      },
      {
        title: "Final",
        plan: `خطة الفاينل:
الاختبار عبارة عن خيارات واوتبوت وايرورز وكتابة كود

مطلوب منكم تتقنون خطة الميد كاملة مع تجميعات التشابترات السابقة، وتحديدًا الآوتبوت والايرورز. كذلك تتقنون تجميعات اللاب الثاني، لأن الكود غالبًا يكون على نفس التشابتر.

بعدها تدخلون بالجزئية الجديدة:

Chapter 8:
شرح التشابتر
لاب 11
تدريب على أفكار التشابتر

Chapter 9:
شرح التشابتر
لاب 12

Chapter 10:
شرح التشابتر
لاب 13

بعد ما تخلصونها تدخلون على تجميعات تشابتر ٧ و ٨ و ٩ و ١٠، ثم الفاينلز السابقة. أغلب أسئلتها محلولة بالتجميعات.

عن تشابتر 8 و 9 و 10:
أسئلتها غالبًا خيارات أو اوتبوت أو ايرورز، ونادر تجي كتابة كود. لتشابتر 8 فيه سؤالين كتابة كود للتدريب، وفيه أسئلة في قسم Makeup Lab.

بالتوفيق للجميع`,
        drills: [
          ...drill(7, "Output & Error", [
            "( Part 1 ) MCQs Questions",
            "( Part 2 ) Output Questions",
            "( Part 3 ) Finding Errors",
          ]),
          ...drill(8, "Output & Error", ["Output & Error ( تجميعات )"]),
          ...drill(9, "Output & Error", ["Output & Error ( تجميعات )"]),
          ...drill(10, "Output & Error", [
            "Output & Error ( تجميعات ) - Part 1",
            "Output & Error ( تجميعات ) - Part 2",
          ]),
        ],
        past: [
          {
            title: "Final | الفصل الثاني 1447",
            term: "الفصل الثاني 1447",
            badge: "must",
            note: "مشروح كامل: خيارات، وآوتبوت، وإيرورز",
          },
          { title: "Final | الفصل الأول 1447", term: "الفصل الأول 1447" },
          { title: "Final | الفصل الثالث 1446", term: "الفصل الثالث 1446" },
          { title: "Final | الفصل الثاني 2022", term: "الفصل الثاني 2022" },
        ],
        mock: [1, 2, 3, 4, 5].map((n) => ({ title: `Final Mock ${n}`, min: 120 })),
      },
    ],
    extra: [],
  },
  "java-2": {
    third: AHMED,
    start: [
      {
        t: "text",
        title: "عن المادة وتوزيع الدرجات",
        draft: true,
        body: `أهلًا بالجميع، حياكم الله

المادة أسهل من جافا 1 بمراحل وأفكارها أخف، وحتى اللي بتأخذونه من جافا 1 بيكون بأبسط صورة له.

توزيع الدرجات:
ميد واحد من ٢٠
كويز واحد من ١٠
٢ لاب اكزام، كل واحد ١٠
بروجكت من ١٠
فاينل من ٤٠

طريقة الأسئلة النظرية:
غالبًا خيارات، آوتبوت، إيرور، إكمال الكود. ما بتكتبون أكواد من الصفر، بيكون عندكم كود متكامل وتكملون عليه.

التجميعات:
كل اختبار له تجميعات خاصة فيه، حتى الكويزات والايڤال.

التتوريال:
لابات وتتوريالز المنهج بعضها معقد وما تكون واضحة، لذلك تقدرون تعتمدون على تتوريال أحمد. يغطي كل أفكار التشابتر وفيه أنواع أسئلة مختلفة: كتابة كود، خيارات، آوتبوت، إيرور، إكمال كود.`,
      },
      v("مراجعة أساسيات جافا 1", "استذكار سريع للمفاهيم الرئيسية اللي تنتقل معكم من جافا 1"),
      p("مراجعة أساسيات جافا 1 | الملف"),
      v("كيف تحمّل NetBeans أو Eclipse؟"),
      v("كيف تحذف الكومنتس اللي بكل كلاس"),
      v("تسليم الملفات"),
    ],
    chapters: [
      {
        n: 1,
        title: "Classes and Objects",
        folders: {
          [EXPLAIN]: [
            ...parts(1, [
              "Introduction to Object-Oriented Programming",
              "Creating Classes and Objects",
              "Access Modifiers and Encapsulation",
              "Setters and Getters",
              "Instance Variables vs Local Variables",
              "The this Keyword",
              "Constructors",
              "Constructor Overloading",
              "Using this() with Constructors",
              "The toString() Method",
              "Working with Multiple Classes",
              "UML Class Diagrams",
            ]),
            p("Chapter 1 | ملخص التشابتر"),
          ],
          [LABS]: [...lab(0, [""]), ...lab(1, [""])],
          [AHMED]: tut(1, ["Exercise 1"]),
          [BOOK]: ["Exercise 1", "Exercise 2", "Exercise 3"].map((x) => v(`Tutorial 1 ( المنهج ) | ${x}`)),
        },
      },
      {
        n: 2,
        title: "static and final",
        old: "Inheritance",
        folders: {
          [EXPLAIN]: [
            ...parts(2, [
              "Review of Chapter 1",
              "The static Keyword",
              "Static Import and Immutable Strings",
              "Final Instance Variables",
            ]),
            p("Chapter 2 | ملخص التشابتر"),
          ],
          [LABS]: lab(2, ["Ex1 & Ex2 & Ex3", "Problem"]),
          [AHMED]: tut(2, ["Exercise 1"]),
          [BOOK]: ["Exercise 1", "Exercise 2", "Exercise 3"].map((x) => v(`Tutorial 2 ( المنهج ) | ${x}`)),
        },
      },
      {
        n: 3,
        title: "Relationships: Composition and Inheritance",
        old: "Polymorphism",
        folders: {
          [EXPLAIN]: [
            ...parts(3, [
              "Composition",
              "Introduction to Inheritance",
              "Inheritance Example",
              "Superclasses & Subclasses",
              "Access Modifiers in Inheritance (Protected)",
              "Method Overriding",
              "Constructors in Inheritance",
              [
                "CommissionEmployee Example",
                "الدقيقة 17:20: ما يفرق إذا استدعيت القيت عن طريق السوبر أو بشكل مباشر، لأنك وارث الميثود. يفرق فقط إذا سويت لها اوفررايد",
              ],
              "Extra Slides & Extra Concepts",
            ]),
            p("Chapter 3 | ملخص التشابتر"),
          ],
          [LABS]: [
            ...lab(3, ["Exercise 1", "Exercise 2"]),
            ...lab(4, ["Exercise 1 - Exercise 3", "Problem"]),
          ],
          [AHMED]: tut(3, [
            [
              "Exercise 1",
              "اختياري وتقدرون تخلونه آخر شيء. يجمع أفكار الآراي، واحتمال ضعيف يجيكم",
              "optional",
            ],
            "Exercise 2",
          ]),
          [BOOK]: [v("Tutorial 3 ( المنهج )")],
        },
      },
      {
        n: 4,
        title: "Polymorphism",
        old: "Abstract Classes and Interfaces",
        folders: {
          [EXPLAIN]: [
            ...parts(4, [
              "Introduction to Polymorphism",
              "Downcasting & instanceof",
              "Polymorphism Slides",
              "Abstract Classes and Methods",
              "Abstract Slides",
              "Payroll System ( Full Example & Slides )",
              "Final Methods and Classes",
              "The Problem with Calling Methods from Constructors !",
              "Interfaces",
              "Interfaces Slides",
            ]),
            p("Chapter 4 | Downcasting Lion Example"),
            p("Chapter 4 | ملخص التشابتر"),
          ],
          [LABS]: [
            ...lab(5, ["Exercise 1 & Exercise 2", "Exercise 3 & Exercise 4"]),
            ...lab(6, ["Exercise 1 - Exercise 3", "Problem"]),
            ...lab(7, [""]),
          ],
          [AHMED]: tut(4, ["Exercise 1"]),
          [BOOK]: [v("Tutorial 4 ( المنهج )")],
        },
      },
      {
        n: 5,
        title: "Exception Handling",
        folders: {
          [EXPLAIN]: [
            ...parts(5, [
              "Introduction to Exception",
              "Try-Catch",
              "Multiple Catch Blocks",
              "Catch Order",
              "Finally Block",
              "Throw",
              "Checked, Unchecked & Throws",
              "Rethrow & Throws in Overriding",
              [
                "Stack Unwinding, Stack Trace & Chained Exceptions",
                "أضفت نقطة إضافية بعد الدقيقة 6:38، شيكوا عليها",
                "updated",
              ],
              ["Custom Exceptions", "مهم جدًا للي عندهم ايڤال", "must"],
              "Pre/Post Conditions & Assert",
            ]),
            p("Chapter 5 | ملخص التشابتر"),
          ],
          [LABS]: lab(8, ["Exercise 1 - Exercise 3", "Exercise 4"]),
          [EVAL]: [1, 2, 3, 4].flatMap((n) => [
            p(`EVAL1 - Q${n} | السؤال والحل`),
            v(`EVAL1 - Q${n} | الشرح`),
          ]),
          [BOOK]: ["Exercise 1", "Exercise 2", "Exercise 3"].map((x) => v(`Tutorial 8 ( المنهج ) | ${x}`)),
        },
      },
      {
        n: 6,
        title: "Generics",
        old: "Generic Classes and Methods",
        folders: {
          [EXPLAIN]: [
            ...parts(6, [
              "Introduction to Generics",
              "Generic Methods",
              "Upper Bound",
              "Overloading Generic Methods",
              ["Generic Classes", "أعدت شرحه وغيرت مثال الستاك. اللي ما اتضحت له الجزئية يعيده", "updated"],
              ["Generic Classes with Generic Methods", "أعدت شرحه مع البارت الخامس", "updated"],
              "Generic Classes: Key Points",
              ["Raw Types", "بعض الدكاترة حاذفينه. افهموه بشكل سريع احتياطًا", "rare"],
              ["ArrayList", "بعض الدكاترة حاذفينه. افهموه بشكل سريع احتياطًا", "rare"],
              ["Wildcards", "بعض الدكاترة حاذفينه. افهموه بشكل سريع احتياطًا", "rare"],
            ]),
            p("Chapter 6 | ملخص التشابتر"),
          ],
          [LABS]: lab(9, ["Exercise 1 - Exercise 3"]),
          [AHMED]: tut(6, ["Exercise 1"]),
        },
      },
      {
        n: 7,
        title: "GUI Components",
        folders: {
          [EXPLAIN]: [
            ...parts(7, [
              "Introduction to GUI",
              "Your First Window",
              "Extending JFrame",
              [
                "GUI Components",
                "الراديو بوتن والتشيك بوكس والكومبو بوكس واللست ما قد جت بالفاينلز، تعرفوا عليها للاحتياط",
              ],
              "Layout Managers",
              "JPanel & Login Form",
              "GUI Design: Evaluation Examples 1",
              ["GUI Design: Evaluation Examples 2", "ممكن تسكبونه للفاينل", "skip"],
              "Event Handling: ActionListener",
              "Event Handling: Evaluation Examples (Buttons & Text)",
              "Handling Numbers in Events",
              [
                "Event Handling: JCheckBox & JRadioButton",
                "نادر جدًا يجي بالفاينل، لكن شوفوه احتياط لأنه مو محذوف",
                "rare",
              ],
            ]),
            p("Chapter 7 | ملخص التشابتر"),
          ],
          [EVAL]: [p("Lab 10 | BMI Calculator ( السؤال والحل )"), p("Chapter 7 | أسئلة ايڤالويشن سابقة")],
        },
      },
    ],
    exams: [
      {
        title: "Lab Exam 1",
        plan: `خطة الاختبار العملي الأول:

- شرح التشابتر الأول كامل
- تتوريال أحمد 1 ( اكسرسايز 1 )

- شرح التشابتر الثاني كامل
- تتوريال أحمد 2 ( اكسرسايز 1 )

- شرح التشابتر الثالث كامل
- تتوريال أحمد 3 ( اكسرسايز 2 )

بعد ما تنتهون من الشرح تدخلون على الاختبارات السابقة، مرتبة من الأحدث للأقدم. مستواها أغلبه بسيط والأفكار متقاربة.

تتوريال 3 - اكسرسايز 1 اختياري، خلوه آخر شيء. يغطي الكومبزشن مع الآراي، واحتمال ضعيف أنه يجيكم.

وبالتوفيق للجميع`,
        past: [
          "الفصل الأول 1447",
          "الفصل الثالث 1446",
          "الفصل الثاني 1446",
          "الفصل الأول 1446",
          "الفصل الثالث 2023",
        ].map((term) => ({ title: `Lab Exam 1 | ${term}`, term, ch: [1, 2, 3] })),
      },
      {
        title: "Midterm",
        plan: `خطة الميد:
مبدئيًا شرح التشابتر والتتوريال إذا مذاكرينه من أول ما يحتاج تعيدونه

Chapter 1:
شرح التشابتر
تتوريال أحمد 1 - اكسرسايز 1
تجميعات تشابتر 1

Chapter 2:
شرح التشابتر
تتوريال أحمد 2 - اكسرسايز 1
تجميعات تشابتر 2

Chapter 3:
شرح التشابتر
تتوريال أحمد 3 - اكسرسايز 2
تجميعات تشابتر 3

Chapter 4:
شرح التشابتر
تتوريال أحمد 4 - اكسرسايز 1
تجميعات تشابتر 4

بعد ما تخلصون التجميعات:
١- ميد الفصل الأول 1447، عليه علامة «مهم جدًا»
٢- تراجعون باقي الميدات عشان تتعودون على طريقة الأسئلة
٣- تحلون الاختبارات التجريبية على الورق خلال ساعة

توزيع الاختبار:
٨ خيارات - ٤ درجات
آوتبوت - ٥ درجات
٤ إيرورز - ٦ درجات ( نص على تحديد الخطأ، ودرجة على التوضيح أو التصحيح )
إكمال الكود - ٥ درجات، غالبًا على التشابتر الرابع

أهم التجميعات إذا وقتكم ضيق:
Chapter 2: الخيارات
Chapter 3: الخيارات من سؤال 14، والآوتبوت من سؤال 6، والإيرورز 11 و 13 و 14 و 15، وسؤال الإكمال
Chapter 4: الخيارات من سؤال 23، والآوتبوت من سؤال 9، والإيرورز من سؤال 10، وأسئلة الإكمال كاملة

وفالكم أعلى الدرجات`,
        drills: [
          ...drill(1, "Classes and Objects", ["MCQs", "Output & Errors"]),
          ...drill(2, "this, static, final", ["MCQs", "Output", "Errors"]),
          ...drill(3, "Composition & Inheritance", [
            "MCQs",
            "Output Questions 1-6",
            "Output Questions 7-12",
            "Errors Question 1-10",
            "Errors Question 11-15",
            "Complete the code",
          ]),
          ...drill(4, "Polymorphism & Interfaces", [
            "MCQs 1-21",
            "MCQs 22-42",
            "Output Questions 1-7",
            "Output Questions 8-14",
            "Errors",
            ["Complete the code", "أهم جزئية للميد"],
            "Write the code",
          ]),
          p("Midterm Review CH1-CH4 | ملخص الميد", "ملخص لجزئية الميد والأفكار المهمة", "must"),
        ],
        past: [
          {
            title: "Midterm | الفصل الأول 1447",
            term: "الفصل الأول 1447",
            ch: [1, 2, 3, 4],
            badge: "must",
            note: "سؤال MultipleOfPrint: التصحيح المكتوب ناقص. الميثود من كلاس ثاني، فلازم تنشئون اوبجكت أو تستدعونها باسم الكلاس بعد ما تصير static",
          },
          ...[
            "الفصل الأول 1448",
            "الفصل الثاني 1447",
            "الفصل الثالث 1446",
            "الفصل الثاني 1446",
            "الفصل الأول 2023",
            "الفصل الأول 2022",
          ].map((term) => ({ title: `Midterm | ${term}`, term, ch: [1, 2, 3, 4] })),
        ],
        mock: ["A", "B", "C"].map((x) => ({
          title: `Midterm | اختبار تجريبي Model ${x}`,
          ch: [1, 2, 3, 4],
          min: 60,
        })),
      },
      {
        title: "Quiz",
        plan: `خطة الكويز ( Chapter 5 ):
شرح التشابتر الخامس كامل
ثم التجميعات

البارت الأول من أسئلة الخيارات صعب شوي ويركز عالآوتبوت. لو واجهتوا صعوبة ابدؤوا بالبارت الثاني، ولابد ترجعون للأول.
أول سؤالين من أسئلة الآوتبوت طويلة لأنها من فاينلز. تقدرون تبدون من السؤال الثالث وترجعون لها إذا خلصتوا.`,
        drills: [
          ...drill(5, "Exception Handling", [
            "MCQs 1-13",
            "MCQs 14-28",
            "Output Questions",
            "Errors & Complete the code",
            "Write the code",
          ]),
          p("Chapter 5 | أسئلة خيارات إضافية", "مب من التجميعات لكن تستفيدون منها للتدريب"),
          p("Chapter 5 | أسئلة خيارات إضافية ( مع الحل )", "فيه شرح بالعربي تحت كل سؤال"),
        ],
        past: [{ title: "Quiz | الفصل الأول 1448", term: "الفصل الأول 1448", ch: [5] }],
      },
      {
        title: "Lab Exam 2",
        plan: `خطة الاختبار العملي الثاني:
- شرح التشابتر السادس إلى البارت السابع
- تتوريال أحمد 6 ( اكسرسايز 1 )

بعد ما تخلصون تدخلون بالاختبارات السابقة، ثم التجريبية. التجريبية مستواها أعلى شوي لكن تدربكم على الجينرك أكثر.

طلاب التجسير فقط:
١- تراجعون التشابتر الرابع وتتدربون على تتوريال أحمد ٤ - اكسرسايز ١
٢- تتدربون على أفكار الصباحي
٣- تشيكون على اللاب البديل، يغطي أغلب التشابترات ومنها الخامس
٤- آخر اختبار تجريبي يغطي الجينرك مع مفاهيم التشابتر الرابع

اللي عندهم لاب بديل:
يغطي من الأول للسادس، فلابد تتدربون على كل التشابترات السابقة. لكل تشابتر تتوريال أحمد، ما عدا الخامس تدريبه في مجلد ايڤالويشن.`,
        past: [
          { title: "Lab Exam 2 | الفصل الثاني 1447", term: "الفصل الثاني 1447", ch: [6] },
          { title: "Lab Exam 2 | الفصل الأول 1448", term: "الفصل الأول 1448", ch: [6] },
          {
            title: "Makeup Lab | الفصل الثاني 1447",
            term: "الفصل الثاني 1447",
            ch: [1, 2, 3, 4, 5, 6],
            badge: "bridge",
          },
        ],
        mock: [
          ...["Order", "Scores", "Student", "Department"].map((x, i) => ({
            title: `Lab Exam 2 | MOCK ${i + 1} - ${x}`,
            ch: [6],
            min: 60,
            ...(i === 3 && { note: "يغطي فكرة مختلفة عن الأفكار السابقة" }),
          })),
          { title: "Lab Exam 2 | MOCK - Subscription", ch: [4, 6], min: 60, badge: "bridge" as const },
        ],
      },
      {
        title: "Final",
        plan: `خطة الفاينل:
مبدئيًا لابد تتقنون تجميعات الميد بالإضافة إلى تجميعات الكويز. بعدها يبقى لكم التشابتر السادس والسابع

١- تشوفون شرح التشابتر السادس، ثم تدخلون على تجميعاته
٢- تشوفون شرح التشابتر السابع، ثم تخلصون تجميعاته

في حال كان عندكم مشاكل بالتشابترات القديمة، لكل تشابتر ملخص تراجعونه، وتتدربون على تتوريال أحمد جزئية كتابة الكود.

عن التشابتر السابع:
ممكن تسكبون البارت الثامن، والباقي كله معكم. بارت ١٢ نادر جدًا يجي لكن شوفوه احتياط.
لا تشيلون هم التشابتر هذا، أسئلته جدًا واضحة بالفاينلز.

وكذا إن شاء الله تكونون مستعدين للفاينل. الفاينلز السابقة تتدربون عليها وتشوفون توزيع الأسئلة، وكل أسئلتها مشروحة أصلًا.`,
        drills: [
          ...drill(6, "Generics", []),
          ...drill(7, "GUI", [
            "Question 1",
            "Question 2",
            "Question 3",
            "Question 4",
            "Question 5",
            "Question 6",
          ]),
        ],
        past: [
          { title: "Final | الفصل الثاني 1447", term: "الفصل الثاني 1447" },
          { title: "Final | الفصل الأول 1447", term: "الفصل الأول 1447" },
          { title: "Final | الفصل الثالث 1446", term: "الفصل الثالث 1446" },
          { title: "Final | الفصل الأول 2023", term: "الفصل الأول 2023" },
          { title: "Final | 2024", term: "2024", note: "غير مكتمل" },
          { title: "Final | الفصل الثاني 2023", term: "الفصل الثاني 2023", note: "غير مكتمل" },
          { title: "Final | الفصل الثاني 2022", term: "الفصل الثاني 2022", note: "غير مكتمل" },
        ],
      },
    ],
    extra: [
      {
        title: "Project",
        rows: [
          p("Project | وصف المشروع"),
          p("Project | شرح المشروع بالتفصيل", "اقرؤوه على مهلكم قبل ما تبدؤون"),
          p("Project | عينة Class Diagram", "للتوضيح فقط، لا تنسخونها"),
          p("Project | عينة One-page Explanation", "للتوضيح فقط، لا تنسخونها"),
        ],
      },
      {
        title: "Assignments",
        rows: [
          p("Assignment 1 | الأسئلة"),
          v("Assignment 1 | Ex1 & Ex2"),
          v("Assignment 1 | Exercise 3"),
          p("Assignment 1 | الحل"),
        ],
      },
    ],
  },
};
