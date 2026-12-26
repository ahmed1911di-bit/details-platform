"use client";
import type { AnswerValue, CodeAnswer } from "@/db/schema";
import { toast } from "./client";
import { Ic } from "./ui";

export const codeOf = (v: AnswerValue | undefined): CodeAnswer | null =>
  typeof v === "object" && v && "src" in v ? v : null;
/** إجابة سؤال «اكتب الكود»: مساحة كتابة، أو ملفات .java، أو الاثنين */
export function CodeInput({
  start,
  mode,
  value,
  set,
  auto,
}: {
  auto?: boolean | "self";
  start: string;
  mode: "text" | "file" | "both";
  value: AnswerValue | undefined;
  set: (v: AnswerValue) => void;
}) {
  const v = codeOf(value),
    src = v?.src ?? (mode === "file" ? "" : start),
    files = v?.files ?? [];
  const put = (x: Partial<CodeAnswer>) => set({ src: v?.src ?? "", files, ...x });
  const add = async (l: FileList | null) => {
    const list = [...(l ?? [])];
    if (!list.length) return;
    if (list.some((f) => !/\.(java|txt)$/i.test(f.name))) return toast("ارفع ملفات .java أو .txt", true);
    if (list.some((f) => f.size > 60_000)) return toast("الملف كبير. الحد 60 KB", true);
    const got = await Promise.all(
      list.map(async (f) => ({ name: f.name.slice(0, 120), code: (await f.text()).replace(/\r\n?/g, "\n") })),
    );
    const all = [...files.filter((f) => !got.some((g) => g.name === f.name)), ...got];
    if (all.length > 6) return toast("الحد 6 ملفات", true);
    put({ files: all });
  };
  return (
    <div className="cin">
      {mode !== "file" && (
        <label className="qlab">
          <span>اكتب الكود هنا</span>
          <textarea
            className="qtext mono"
            dir="ltr"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="off"
            maxLength={40_000}
            rows={Math.min(22, Math.max(9, src.split("\n").length + 1))}
            value={src}
            onChange={(e) => put({ src: e.target.value })}
            onKeyDown={(e) => {
              const t = e.currentTarget,
                a = t.selectionStart;
              // Tab مسافات، وEnter ينزل بنفس بداية السطر اللي قبله
              const line = src.slice(0, a).split("\n").pop()!,
                pad =
                  e.key === "Tab" && !e.shiftKey
                    ? "    "
                    : e.key === "Enter" && !e.nativeEvent.isComposing
                      ? "\n" + /^\s*/.exec(line)![0] + (/\{\s*$/.test(line) ? "    " : "")
                      : "";
              if (!pad || pad === "\n") return;
              e.preventDefault();
              put({ src: src.slice(0, a) + pad + src.slice(t.selectionEnd) });
              requestAnimationFrame(() => t.setSelectionRange(a + pad.length, a + pad.length));
            }}
          />
        </label>
      )}
      {mode !== "text" && (
        <div style={{ marginTop: 10 }}>
          <label className="btn">
            <Ic n="upload" />{" "}
            <span>
              {mode === "both" && "أو "}ارفع ملف <bdi dir="ltr">.java</bdi>
            </span>
            <input
              type="file"
              multiple
              className="sr"
              onChange={(e) => {
                void add(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
          {files.map((f) => (
            <div className="uline" key={f.name}>
              <bdi className="mono sm" dir="ltr" style={{ flex: 1 }}>
                {f.name}
              </bdi>
              <span className="xs mut">{f.code.split("\n").length} سطر</span>
              <button
                type="button"
                className="btn icon"
                onClick={() => put({ files: files.filter((x) => x !== f) })}
                aria-label={`إزالة ${f.name}`}
              >
                <Ic n="x" />
              </button>
            </div>
          ))}
        </div>
      )}
      <p className="xs mut" style={{ margin: "10px 0 0" }}>
        {auto === "self"
          ? "اضغط «شوف الجواب» ونجرب كودك على Java."
          : auto
            ? "نجرب كودك على Java، والمدرّس يقدر يعدّل الدرجة بعدها."
            : "المدرّس يصحح الكود بنفسه، وتوصلك الدرجة بإشعار."}
      </p>
    </div>
  );
}
