import { readFileSync } from "node:fs";
import { decodeHtml, embedHtml, isHtml, needsFrame } from "../src/lib/html";
import assert from "node:assert/strict";
import { test } from "node:test";
import { gradeAnswer, isClose, normCode, normOutput } from "../src/lib/grade";
import { highlight } from "../src/lib/java";
import { clock, count, parseClock, results, sar, sarText } from "../src/lib/fmt";
import { readXlsx, writeCsv, writeXlsx } from "../src/lib/xlsx";
import { discountOf } from "../src/lib/pay";
import { parseStamps } from "../src/actions/content";
import { can } from "../src/lib/perms";

const base = { correctIndex: 1, errorLine: 5, accepted: [] as string[], caseSensitive: true };
test("توقع المخرج: المسافات في الأطراف ما تأثر، وحالة الأحرف تفرق", () => {
  const q = { ...base, type: "output" as const, accepted: ["Hi5\n10"] };
  assert.ok(gradeAnswer(q, "  Hi5  \r\n10 \n\n"));
  assert.ok(!gradeAnswer(q, "hi5\n10"));
  assert.ok(gradeAnswer({ ...q, caseSensitive: false }, "hi5\n10"));
  assert.ok(!gradeAnswer(q, "Hi5 10"));
  assert.ok(!gradeAnswer(q, ""));
});
test("صحّح الخطأ: المسافات داخل الكود والفاصلة المنقوطة الناقصة ما تأثر", () => {
  const q = { ...base, type: "error" as const, accepted: ["ArrayList<Integer> list = new ArrayList<>();"] };
  assert.ok(gradeAnswer(q, { line: 5, fix: "ArrayList < Integer > list=new ArrayList<>( )" }));
  assert.ok(!gradeAnswer(q, { line: 4, fix: "ArrayList<Integer> list = new ArrayList<>();" }));
  assert.ok(!gradeAnswer(q, { line: 5, fix: "ArrayList<Integer> list = newArrayList<>();" }));
  assert.notEqual(normCode('print("a b")'), normCode('print("ab")'));
  assert.equal(normCode("int   x = 5 ;"), normCode("int x=5"));
});
test("الإجابة القريبة فقط تروح للمراجعة", () => {
  const q = { ...base, type: "output" as const, accepted: ["7banana"] };
  assert.ok(isClose(q, "7 banana!"));
  assert.ok(!isClose(q, "compile error here"));
  assert.ok(!isClose({ ...base, type: "mcq" }, 2));
});
test("تلوين Java آمن ويحافظ على النص", () => {
  const src = 'if (a < b && "<script>".length() > 0) { // تعليق <b>\n  return 0x1F; }';
  const h = highlight(src),
    text = h
      .replace(/<[^>]+>/g, "")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, "&");
  assert.equal(text, src);
  assert.ok(!h.includes("<script>") && h.includes('class="kc"') && h.includes('class="c"'));
});
test("صيغ العدد والوقت بالعربي", () => {
  assert.equal(results(1), "نتيجة واحدة");
  assert.equal(results(2), "نتيجتان");
  assert.equal(results(7), "7 نتائج");
  assert.equal(results(12), "12 نتيجة");
  assert.equal(results(103), "103 نتائج");
  assert.equal(count(11, "أ", "ب", "ج", "د"), "11 د");
  assert.equal(clock(716), "11:56");
  assert.equal(parseClock("11:56"), 716);
  assert.equal(parseClock("1:02:05"), 3725);
  assert.equal(parseClock("11:99"), null);
  assert.equal(sar(19900), "\u2066\u20C1\u00a0199\u2069");
  assert.equal(sarText(19950), "199.5 ريال");
});
test("الفواصل: تنرفض خارج مدة الفيديو", () => {
  assert.deepEqual(parseStamps("11:56 Ex2\n00:00 Ex1", 800), [
    { sec: 0, label: "Ex1" },
    { sec: 716, label: "Ex2" },
  ]);
  assert.throws(() => parseStamps("20:00 Ex3", 800), /بعد نهاية الفيديو/);
  assert.throws(() => parseStamps("بدون وقت", 800));
});
test("Excel ذهاب وعودة، وCSV بدون حقن معادلات", () => {
  const rows = [
    ["Chapter 1 | A & B <x>", 5],
    ['نص عربي"', 12.5],
  ];
  assert.deepEqual(readXlsx(writeXlsx("ورقة", ["ا", "ب"], rows)), [
    ["ا", "ب"],
    ["Chapter 1 | A & B <x>", "5"],
    ['نص عربي"', "12.5"],
  ]);
  assert.ok(writeCsv([["=HYPERLINK(1)"]]).includes("'=HYPERLINK"));
  assert.throws(() => readXlsx(new Uint8Array([1, 2, 3])));
});
test("الخصم ما يتجاوز السعر", () => {
  assert.equal(discountOf(19900, { type: "pct", value: 20 }), 3980);
  assert.equal(discountOf(19900, { type: "amt", value: 50000 }), 19900);
});
test("الصفحات المالية ما تنعطى للمساعد حتى لو انكتبت في صلاحياته", () => {
  const a = { role: "assistant", perms: ["content", "sales", "refunds", "settings"] };
  assert.ok(
    can(a, "content") &&
      !can(a, "sales") &&
      !can(a, "refunds") &&
      !can(a, "settings") &&
      !can(a, "assistants") &&
      !can(a, "students"),
  );
  assert.ok(
    can({ role: "admin", perms: [] }, "sales") &&
      !can({ role: "student", perms: ["content"] }, "content") &&
      !can(null, "home"),
  );
});

test("HTML: الترميز والتحقق والتجهيز", () => {
  const enc = new TextEncoder();
  assert.equal(decodeHtml(enc.encode("<p>مرحبا</p>")), "<p>مرحبا</p>");
  assert.ok(
    decodeHtml(
      new Uint8Array([...enc.encode('<meta charset="windows-1256"><p>'), 0xe3, 0xd1, 0xcd, 0xc8, 0xc7]),
    ).endsWith("مرحبا"),
  );
  assert.ok(
    isHtml("<!DOCTYPE html><html></html>") &&
      isHtml("<div>x</div>") &&
      !isHtml("نص عادي") &&
      !isHtml("%PDF-1.7\0<p>"),
  );
  const e = embedHtml("<!DOCTYPE html><html><head><title>x</title></head><body>y</body></html>");
  assert.ok(
    e.startsWith("<!DOCTYPE html><html><head><script>") &&
      e.endsWith("<title>x</title></head><body>y</body></html>"),
  );
  assert.ok(
    needsFrame("a{min-height:100vh}") &&
      needsFrame("nav{position: fixed}") &&
      !needsFrame("<p>عادي</p>") &&
      !needsFrame('<img src="data:image/png;base64,AAA1vh/BB">'),
  );
});
test("كلمة المرور: تشفير ومقارنة ورفض السهلة", async () => {
  const { checkPassword, hashPassword, weakPassword } = await import("../src/lib/password");
  const a = await hashPassword("Frost-77-java"),
    b = await hashPassword("Frost-77-java");
  assert.notEqual(a, b);
  assert.ok(await checkPassword("Frost-77-java", a));
  assert.ok(!(await checkPassword("frost-77-java", a)));
  assert.ok(!(await checkPassword("Frost-77-java", undefined)));
  for (const p of ["a123456", "12345678", "aaaaaaaa", "كلمةمرور"]) assert.ok(weakPassword(p), p);
  for (const p of ["Frost-77-java", "abcd1234", "كلمةمرور1"]) assert.equal(weakPassword(p), null);
});
test("ختم PDF: اسم عربي أو إنجليزي أو فاضي، والملف يبقى سليم", async () => {
  const { PDFDocument } = await import("pdf-lib"),
    { stampPdf } = await import("../src/lib/stamp");
  const d = await PDFDocument.create();
  d.addPage();
  d.addPage();
  const buf = Buffer.from(await d.save());
  for (const n of ["سعد محمد 😀", "Saad Ali", ""]) {
    const out = await stampPdf(buf, n, "0537000000");
    assert.ok(out!.length > buf.length + 100, n);
    assert.equal((await PDFDocument.load(out!)).getPageCount(), 2);
  }
  assert.equal(await stampPdf(Buffer.from("x"), "a", "b"), null);
});
test("أكمل الكود: كل فراغ لازم يصح", async () => {
  const { gradeAnswer, gradeBlanks, isBlank } = await import("../src/lib/grade");
  const q = {
    type: "complete" as const,
    correctIndex: 0,
    errorLine: 0,
    accepted: ["super", "new Dog( )\nnew Dog(name)"],
    caseSensitive: true,
  };
  assert.ok(gradeAnswer(q, { blanks: [" super ", "new Dog()"] }));
  assert.ok(gradeAnswer(q, { blanks: ["super", "new Dog(name)"] }));
  assert.deepEqual(gradeBlanks(q, { blanks: ["Super", "new Dog()"] }), [false, true]);
  assert.ok(!gradeAnswer(q, { blanks: ["super"] }));
  assert.ok(
    isBlank("complete", { blanks: ["super", ""] }) &&
      isBlank("complete", { line: 1, fix: "x" }) &&
      !isBlank("complete", { blanks: ["a", "b"] }),
  );
});

test("الاسم ينكتب على الملف المقفل والصفحة الملفوفة", async () => {
  const { stampPdf } = await import("../src/lib/stamp"),
    { PDFDocument, degrees } = await import("pdf-lib"),
    { execFileSync } = await import("node:child_process"),
    { writeFileSync, readFileSync } = await import("node:fs");
  const d = await PDFDocument.create();
  for (const r of [0, 90, 180, 270]) d.addPage([400, 600]).setRotation(degrees(r));
  writeFileSync("/tmp/s1.pdf", await d.save());
  execFileSync("qpdf", [
    "--encrypt",
    "",
    "owner",
    "256",
    "--modify=none",
    "--",
    "/tmp/s1.pdf",
    "/tmp/s2.pdf",
  ]);
  const out = await stampPdf(readFileSync("/tmp/s2.pdf"), "Saad Ali", "0537000000");
  writeFileSync("/tmp/s3.pdf", out!);
  assert.equal((await PDFDocument.load(out!)).getPageCount(), 4);
  execFileSync("qpdf", ["--encrypt", "secret", "owner", "256", "--", "/tmp/s1.pdf", "/tmp/s4.pdf"]);
  assert.equal(await stampPdf(readFileSync("/tmp/s4.pdf"), "a", "b"), null);
});
test("عنوان الدرس المختصر", async () => {
  const { shortTitle, splitTitle } = await import("../src/lib/labels");
  assert.equal(shortTitle("Chapter 3 ( Part 12 ) | UML Class Diagrams"), "12- UML Class Diagrams");
  assert.equal(shortTitle("Chapter 10 | MCQs"), "MCQs");
  assert.equal(shortTitle("04 - Overtime | الشرح"), "04 - Overtime | الشرح");
  assert.deepEqual(splitTitle("Chapter 1 (Part 2) | Constructors"), {
    title: "Constructors",
    chapter: "Chapter 1",
  });
});

test("ستايل البنك ما يستخدم اسم حركة الظهور (كان يشيل مسافات الكروت في الموقع كله)", () => {
  assert.doesNotMatch(readFileSync("src/app/bank.css", "utf8"), /\.(rv|in|still|going|sliding|pill)\b/);
});

test("خطة الوقت: توزيع الأيام والأولويات", async () => {
  const { arrange, chapterIn, wayFor } = await import("../src/lib/plan");
  const st = (n: number, pri?: 1 | 2 | 3) => ({ n, pri, weight: n });
  const l = [st(1), st(2), st(3), st(4), st(5), st(6), st(7), st(8)];
  for (const [way, left] of [
    ["w", null],
    ["w", 5],
    ["d3", 2],
  ] as const) {
    const r = arrange(l, way, left);
    assert.deepEqual(
      r.groups.flatMap((g) => g.steps.map((s) => s.n)),
      [1, 2, 3, 4, 5, 6, 7, 8],
      "ما يضيع شي والترتيب نفسه",
    );
    assert.ok(r.groups.every((g) => g.steps.length));
  }
  assert.equal(arrange(l, "w", 5).review, "اليوم 5: المراجعة");
  assert.deepEqual(
    arrange(l.slice(0, 2), "w", null).groups.map((g) => g.title),
    ["الأيام 1 إلى 3", "الأيام 4 إلى 6"],
  );
  assert.equal(arrange(l, "n", 1).groups[0].steps[0].n, 8, "بدون أولويات: الأكثر أسئلة أول");
  const p = [st(1, 1), st(2, 2), st(3, 3), st(4)];
  assert.deepEqual(
    arrange(p, "n", 1).groups[0].steps.map((s) => s.n),
    [1],
  );
  assert.deepEqual(
    arrange(p, "d3", 3).skip.map((s) => s.n),
    [3],
  );
  assert.equal(arrange(p, "w", 7).skip.length, 0);
  assert.deepEqual([null, 0, 1, 3, 6, 30].map(wayFor), ["all", "n", "n", "d3", "w", "all"]);
  assert.deepEqual(["Chapter 3 | X", "عن التشابتر السابع", "تشابتر ٤", "مراجعة"].map(chapterIn), [
    3,
    7,
    4,
    null,
  ]);
});

test("الكود داخل الكلام العربي ينفصل كامل، وعلامات الجملة تبقى للعربي", async () => {
  const { runs } = await import("../src/lib/runs");
  const en = (s: string) => runs(s).filter((_, i) => i % 2);
  for (const s of ["", "بدون كود", 'و "apple".compareTo("banana") سالبة.', "a < b", "مثل (int) فقط"])
    assert.equal(runs(s).join(""), s);
  assert.deepEqual(en('"apple".compareTo("banana") سالبة'), ['"apple".compareTo("banana")']);
  assert.deepEqual(en("في التعريف <T extends Comparable<T>>، وش معنى extends هنا؟"), [
    "<T extends Comparable<T>>",
    "extends",
  ]);
  assert.deepEqual(en("الرمز (public static) قبل void."), ["(public static)", "void"]);
  assert.deepEqual(en("النوع Integer (مثل 5) و String."), ["Integer", "String"]);
  assert.deepEqual(en('يطبع "Hi" ثم b.get()'), ['"Hi"', "b.get()"]);
  assert.deepEqual(en("السطر 5 فيه 3 أخطاء"), []);
});
