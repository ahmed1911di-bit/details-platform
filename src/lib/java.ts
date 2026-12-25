/** تلوين Java مثل VS Code (Light+ / Dark+). الناتج HTML آمن: كل نص يمر على esc. */
const KW =
  "abstract|boolean|byte|char|class|default|double|enum|extends|final|float|implements|import|instanceof|int|interface|long|native|new|null|package|private|protected|public|record|short|static|strictfp|super|synchronized|this|throws|transient|true|false|void|var|volatile";
const KC = "assert|break|case|catch|continue|do|else|finally|for|if|return|switch|throw|try|while|yield";
const RE = new RegExp(
  `(\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?(?:\\*\\/|$))|("""[\\s\\S]*?"""|"(?:\\\\.|[^"\\\\\\n])*"|'(?:\\\\.|[^'\\\\])+')|\\b(${KC})\\b|\\b(${KW})\\b|\\b(0[xX][0-9a-fA-F_]+[lL]?|\\d[\\d_]*(?:\\.\\d+)?(?:[eE][+-]?\\d+)?[fdlFDL]?)\\b|\\b([A-Z]\\w*)\\b|\\b([a-z_]\\w*)(?=\\s*\\()|(@\\w+)`,
  "g",
);
const CLS = ["", "c", "s", "kc", "k", "n", "t", "f", "a"];
const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]);

export function highlight(code: string) {
  let out = "",
    last = 0;
  for (const m of code.matchAll(RE)) {
    out += esc(code.slice(last, m.index));
    const i = m.findIndex((g, k) => k > 0 && g !== undefined);
    // التعليقات العربية تنعزل باتجاهها عشان ما تقلب السطر
    out += `<span class="${CLS[i]}"${i === 1 ? ' dir="auto" style="unicode-bidi:isolate"' : ""}>${esc(m[0])}</span>`;
    last = m.index! + m[0].length;
  }
  return out + esc(code.slice(last));
}
export const lineCount = (code: string) => code.replace(/\n$/, "").split("\n").length;
export const cleanCode = (s: string) => s.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
