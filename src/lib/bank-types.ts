import type { Diff, QKind } from "./labels";
/** أشكال بيانات الأسئلة. أنواع فقط، فتنستخدم في الخادم والمتصفح */

/** خطأ واحد في سؤال «صحّح الخطأ» */
export type ErrSpec = {
  /** الأسطر اللي ينقبل اختيارها، وأولها الأساسي */
  l: number[];
  /** التصحيح اللي ينعرض للطالب */
  f: string;
  /** الأسطر بعد التصحيح. null = السطر ينحذف */
  p: Record<string, string | null>;
  ex?: string;
  /** شرط يلزم يكون في تصحيح الطالب، أو يكفي لحاله */
  must?: string;
  ok?: string;
  /** حذف هذا السطر تصحيح مقبول */
  D?: number;
};
/** اختبار الكود المكتوب: نقاطه بالـ regex، وتجربته على Java */
export type JavaTest = {
  ctx: string[];
  tp?: string;
  r?: string[];
  x?: string;
  t?: string;
  main?: number | boolean;
  into?: [string, string];
  model?: string;
  out?: Record<string, string>;
};
/** رسمة نافذة Swing */
export type Fig = {
  t: string;
  w: number;
  h: number;
  el: [string, string, number, number, number, number, number?][];
  st?: Record<string, string[]>;
  pn?: [number, number, string, string?][];
  fr?: string;
};
export type Imgs = { q?: string[]; o?: (string | null)[]; ex?: string[] };
export type QExtra = {
  img?: Imgs;
  /** أرقام الخيارات الصحيحة في «أكثر من إجابة» */
  right?: number[];
  errs?: ErrSpec[];
  /** المخرج المطلوب، يظهر للطالب مع السؤال */
  exp?: string;
  /** مخرج الكود الصحيح لما نشغله */
  ro?: string;
  /** فراغات ما يقدر التشغيل يتأكد منها */
  unc?: number[];
  /** توضيح كل فراغ */
  bw?: string[];
  /** سؤال كود: الكود المكتوب معطى للقراءة، مو بداية يكمل عليها الطالب */
  show?: 1;
  /** نقاط التصحيح لسؤال الكود */
  rub?: string[];
  jt?: JavaTest;
  /** كلاس فيه main يجرب كود الطالب، ومخرجه مع الحل النموذجي */
  test?: string;
  fig?: Fig;
  /** أجزاء سؤال واحد: نفس الرقم، بالترتيب */
  grp?: string;
  gi?: number;
};

export type JErr = { l: number; a: string; m: string };
/** رد Java على جزء واحد */
export type JPart = {
  v: boolean | null;
  n?: 1;
  c?: 1;
  h?: string;
  o?: string;
  e?: JErr;
} | null;
/** رد Java على كود كامل */
export type JCode = {
  ok: boolean;
  /** كل نقطة تحققت أو لا */
  r: boolean[] | null;
  e?: JErr[];
  o?: string;
  sig?: JErr;
  /** المخرج طابق المطلوب */
  same?: boolean;
  want?: string;
};
/** تصحيح سؤال واحد كما ينحفظ */
export type Marks = {
  /** من 0 إلى 1 */
  s: number;
  /** أجزاء تنتظر الطالب يقارنها بنفسه */
  p: number;
  parts?: JPart[];
  code?: JCode;
  off?: 1;
  /** تعديل الطالب بنفسه */
  me?: Record<string, boolean>;
  rub?: number[];
};
/** كم سؤال من كل نوع، لكل تشابتر ومصدر */
export type Pool = { ch: number; kind: QKind; diff: Diff; top: boolean; fin: boolean; n: number }[];
