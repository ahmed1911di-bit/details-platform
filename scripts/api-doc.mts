/** يكتب docs/API.md من العمليات الفعلية، عشان ما يختلف التوثيق عن الكود: npm run docs:api */
import { readFileSync, writeFileSync } from "node:fs";
const out: string[] = [
  "# API reference (generated)",
  "",
  "Run `npm run docs:api` after you change an action. Do not edit by hand.",
  "",
  'Every row is `POST /api/a/<name>` with a JSON body. Success: 200 + JSON. Failure: `{ "error": "Arabic message" }` with 400, 401, 403, 404, 409, 413, 415 or 429.',
  "",
];
for (const [f, t] of [
  ["auth", "Auth"],
  ["student", "Student"],
  ["bank", "Student: question bank"],
  ["content", "Admin: content"],
  ["bank-admin", "Admin: question bank"],
  ["admin", "Admin: people, sales, settings"],
] as const) {
  const s = readFileSync(`src/actions/${f}.ts`, "utf8"),
    rows: string[] = [];
  const alias = Object.fromEntries(
    [...s.matchAll(/const (\w+) = \{ perm: "(\w+)" \}/g)].map((m) => [m[1], m[2]]),
  );
  for (const m of s.matchAll(/^export const (\w+) = action\(/gm)) {
    let i = m.index + m[0].length,
      d = 1,
      cut = -1,
      cut2 = -1,
      q = "";
    for (; i < s.length && d; i++) {
      const c = s[i];
      if (q) {
        if (c === "\\") i++;
        else if (c === q) q = "";
        continue;
      }
      if (`"'\``.includes(c)) q = c;
      else if ("([{".includes(c)) d++;
      else if (")]}".includes(c)) d--;
      else if (c === "," && d === 1) {
        if (cut < 0) cut = i;
        else if (cut2 < 0) {
          cut2 = i;
          break;
        }
      }
    }
    const need = s.slice(m.index + m[0].length, cut).trim(),
      perm = /p\("(\w+)"\)/.exec(need)?.[1] ?? alias[need];
    const raw = s
      .slice(cut + 1, cut2)
      .replace(/, ("[^"]*[\u0600-\u06FF][^"]*"|\{ error: "[^"]*" \})/g, "")
      .replace(/"[^"]*[\u0600-\u06FF][^"]*"(?=\))(?<!literal\("[^"]*")/g, "")
      .replace(/\/\*.*?\*\//gs, "")
      .replace(/z\s*\.object\(/g, "")
      .replace(/z\s*\./g, "")
      .replace(/,?\s+\)/g, ")")
      .replace(/, \}/g, " }")
      .replace(/\(\)/g, "")
      .replace(/\s+/g, " ")
      .replace(/, ([})\]])/g, " $1")
      .replace(/([(\[]) /g, "$1")
      .replace(/ ([)\]])/g, "$1")
      .replace(/ \./g, ".")
      .replaceAll("|", "\\|")
      .trim();
    // «object(» انحذفت من أول النص، فقوسها الأخير زايد
    const depth = (raw.match(/\(/g)?.length ?? 0) - (raw.match(/\)/g)?.length ?? 0),
      input = depth < 0 && raw.endsWith(")") ? raw.slice(0, -1).trim() : raw;
    rows.push(
      `| \`${m[1]}\` | ${perm ? `perm: ${perm}` : need.replace(/"/g, "")} | \`${input.slice(0, 420).replaceAll("`", "'")}${input.length > 420 ? " …" : ""}\` |`,
    );
  }
  const used = [...s.matchAll(/^const (\w+) = (z\s*\.[^;]+|\{\s*\w+: z[^;]+);$/gm)]
    .filter((m) => !m[2].includes("action("))
    .map(
      (m) =>
        `- \`${m[1]}\`: \`${m[2]
          .replace(/\s+/g, " ")
          .replace(/ \./g, ".")
          .replace(/, ("[^"]*[\u0600-\u06FF][^"]*"|\{ error: "[^"]*" \})/g, "")
          .replace(/"[^"]*[\u0600-\u06FF][^"]*"(?=\))(?<!literal\("[^"]*")/g, "")
          .replace(/\/\*.*?\*\//gs, "")
          .replace(/z\s*\./g, "")
          .replace(/,?\s+\)/g, ")")
          .replace(/, \}/g, " }")
          .replace(/\(\)/g, "")
          .slice(0, 260)}\``,
    );
  out.push(
    `## ${t}`,
    "",
    "| Action | Who | Input |",
    "|---|---|---|",
    ...rows,
    "",
    ...(used.length ? ["Shared shapes:", "", ...used, ""] : []),
  );
}
// كل عملية في السجل لازم تكون موثقة
const { registry } = await import("../src/actions"),
  have = out.join("\n"),
  gone = Object.keys(registry).filter((k) => !have.includes(`| \`${k}\` |`));
if (gone.length) throw new Error(`عمليات ناقصة من التوثيق: ${gone.join(", ")}`);
writeFileSync("docs/API.md", out.join("\n"));
console.log(out.filter((l) => l.startsWith("| `")).length, "actions");
