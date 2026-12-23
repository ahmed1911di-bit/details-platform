/** شروط كلمة المرور. نفس الملف يشتغل في الصفحة (العلامات) وفي السيرفر (القرار)، فما يختلفون */
export type Rule = { label: string; ok: boolean };
export const passwordRules = (pw: string): Rule[] => [
  { label: "8 خانات أو أكثر", ok: pw.length >= 8 },
  { label: "فيها حرف واحد على الأقل", ok: /\p{L}/u.test(pw) },
  { label: "فيها رقم واحد على الأقل", ok: /\p{Nd}/u.test(pw) },
];
