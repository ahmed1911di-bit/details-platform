"use client";
import { useState, type ReactNode } from "react";
import type { AnswerValue } from "@/db/schema";
import type { Fig, Imgs } from "@/lib/bank-types";
import { highlight } from "@/lib/java";
import { runs } from "@/lib/runs";
import { inset, paint } from "./blanks";
import { toast } from "./client";
import { Ic } from "./ui";

/** عربي وسطه كود أو إنجليزي: كل واحد باتجاهه */
export const Mixed = ({ children }: { children: string }) => (
  <>
    {runs(children).map((p, i) =>
      i % 2 ? (
        <bdi key={i} dir="ltr">
          {p}
        </bdi>
      ) : (
        p
      ),
    )}
  </>
);
/** نص فيه `كود` بين علامتين */
export const Rich = ({ children }: { children: string }) => (
  <>
    {children.split(/`([^`]+)`/).map((p, i) =>
      i % 2 ? (
        <code key={i} dir="ltr" style={{ unicodeBidi: "isolate" }}>
          {p}
        </code>
      ) : (
        <Mixed key={i}>{p}</Mixed>
      ),
    )}
  </>
);
const arabic = (s: string) => /[\u0600-\u06ff]/.test(s);
/** نص السؤال: الإنجليزي كله ينكتب من اليسار */
export const Prompt = ({ children, n }: { children: string; n?: number }) => {
  const ar = !children || arabic(children);
  return (
    <div className={`qp ${ar ? "" : "en"}`} dir={ar ? undefined : "ltr"}>
      {n !== undefined && (ar ? `السؤال ${n}: ` : `${n}. `)}
      {ar ? (
        <Rich>{children}</Rich>
      ) : (
        children.split(/`([^`]+)`/).map((p, i) => (i % 2 ? <code key={i}>{p}</code> : p))
      )}
    </div>
  );
};

const src = (id: string) => `/api/pic/${id}`;
/** صور السؤال. الضغط على الصورة يكبرها */
export function Pics({ ids, small }: { ids?: string[]; small?: boolean }) {
  const [big, setBig] = useState("");
  if (!ids?.length) return null;
  return (
    <div className={`pics ${small ? "sm" : ""} ${ids.length > 1 ? "many" : ""}`}>
      {ids.map((id) => (
        <button type="button" key={id} onClick={() => setBig(id)} aria-label="تكبير الصورة">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src(id)} alt="صورة السؤال" loading="lazy" decoding="async" />
        </button>
      ))}
      {big && (
        <dialog
          className="picbig"
          ref={(d) => {
            if (d && !d.open) d.showModal();
          }}
          onClose={() => setBig("")}
          onClick={(e) => e.currentTarget.close()}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src(big)} alt="صورة السؤال" />
          <button type="button" className="btn icon" aria-label="إغلاق">
            <Ic n="x" />
          </button>
        </dialog>
      )}
    </div>
  );
}
/** محتوى خيار: نص أو صورة أو الاثنين */
export const OptBody = ({ text, pic }: { text: string; pic?: string | null }) => (
  <>
    {pic && (
      // eslint-disable-next-line @next/next/no-img-element
      <img className="optpic" src={src(pic)} alt={text || "صورة الخيار"} loading="lazy" />
    )}
    {text &&
      (arabic(text) || /^`[^`]+`$/.test(text.trim()) ? (
        <span className={/^`[^`]+`$/.test(text.trim()) ? "onlyc" : "oar"}>
          <Rich>{text}</Rich>
        </span>
      ) : (
        <span dir="ltr" className={isCode(text) ? "ocode" : "oen"}>
          {text.replace(/`/g, "")}
        </span>
      ))}
  </>
);
const isCode = (o: string) =>
  !/[^\d]\.$/.test(o) && /[;{}()<>]|^\w+ .*=/.test(o) && !/ (is|can|must|the|a|does|to) /.test(o);

/** أكثر من إجابة صحيحة */
export function MultiPick({
  options,
  img,
  value,
  set,
  cls,
  off,
}: {
  options: string[];
  img?: Imgs;
  value: AnswerValue | undefined;
  set: (v: AnswerValue) => void;
  cls?: (k: number) => string;
  off?: (k: number) => boolean;
}) {
  const on = typeof value === "object" && value && "picks" in value ? value.picks : [];
  return (
    <div role="group" aria-label="الخيارات">
      <p className="xs mut" style={{ margin: "8px 0 0" }}>
        اختر كل الإجابات الصحيحة
      </p>
      {options.map((o, k) => (
        <label key={k} className={`opt ${cls?.(k) ?? ""}`}>
          <input
            type="checkbox"
            checked={on.includes(k)}
            disabled={off?.(k)}
            onChange={() =>
              set({ picks: on.includes(k) ? on.filter((x) => x !== k) : [...on, k].sort((a, b) => a - b) })
            }
          />
          <OptBody text={o} pic={img?.o?.[k]} />
        </label>
      ))}
    </div>
  );
}

const AUTO = {
  spellCheck: false,
  autoCapitalize: "off",
  autoCorrect: "off",
  autoComplete: "off",
} as const;
/** سطر كود ملون. النص يمر على esc داخل highlight */
export const Hl = ({ children }: { children: string }) => (
  <span
    className="cbt"
    style={inset(children)}
    dangerouslySetInnerHTML={{ __html: paint(children) || " " }}
  />
);
/** صحّح الخطأ: يضغط على السطر ويعدله تحت. n = كم خطأ في الكود */
export function LinePick({
  code,
  n,
  value,
  set,
}: {
  code: string;
  n: number;
  value: AnswerValue | undefined;
  set: (v: AnswerValue) => void;
}) {
  const v = typeof value === "object" && value && "lines" in value ? value : { lines: [], fixes: {} },
    L = code.split("\n");
  const tog = (l: number) => {
    if (v.lines.includes(l)) return set({ ...v, lines: v.lines.filter((x) => x !== l) });
    if (n === 1) return set({ ...v, lines: [l] });
    if (v.lines.length >= n) return toast(`عدد الأخطاء ${n}. شيل سطر عشان تختار غيره.`);
    set({ ...v, lines: [...v.lines, l].sort((a, b) => a - b) });
  };
  const fix = (l: number, x: string | null) => {
    const f = { ...v.fixes };
    if (x === null) delete f[l];
    else f[l] = x;
    set({ ...v, fixes: f });
  };
  return (
    <>
      <p className="mut sm" style={{ margin: "12px 0 0" }}>
        {n > 1 ? `الكود فيه ${n} أخطاء. اضغط على أسطرها، وعدّل كل سطر تحت.` : "اضغط على سطر الخطأ، وعدّله تحت."}
      </p>
      <div className="cb pick" dir="ltr" role="group" aria-label="أسطر الكود">
        {L.map((t, k) => (
          <button
            type="button"
            key={k}
            className="cbl"
            role="checkbox"
            aria-checked={v.lines.includes(k + 1)}
            aria-label={`السطر ${k + 1}`}
            onClick={() => tog(k + 1)}
          >
            <span className="cbn" aria-hidden="true">
              {k + 1}
            </span>
            <Hl>{t}</Hl>
          </button>
        ))}
      </div>
      {v.lines.map((l) => (
        <div className="fxl" key={l}>
          <label className="qlab">
            <span>عدّل السطر {l}</span>
            <textarea
              {...AUTO}
              className="qtext mono"
              dir="ltr"
              rows={2}
              maxLength={1000}
              value={v.fixes[l] ?? L[l - 1].trim()}
              onChange={(e) => fix(l, e.target.value)}
            />
          </label>
          <div className="row">
            <button type="button" className="btn s" onClick={() => fix(l, "")}>
              احذف السطر
            </button>
            <button type="button" className="btn s" onClick={() => fix(l, null)}>
              رجّعه مثل أول
            </button>
          </div>
        </div>
      ))}
    </>
  );
}

/* ---------- رسمة نافذة Swing ---------- */
export function FigView({ f }: { f: Fig }) {
  const [st, setSt] = useState<string[] | null>(null);
  const tx = st ?? f.el.map((e) => e[1]),
    an = !!f.pn,
    L = an ? 26 : 2,
    T = an ? 34 : 2,
    W = f.w + L + (an ? (f.pn![0][3] ? 98 : 64) : 2),
    H = f.h + T + (an ? 26 : 4),
    xo = f.t === "Tic Tac Toe",
    live = !!f.st || xo || f.t === "Vote Counter";
  const press = (i: number) => {
    if (f.st) return f.st[i] && setSt(f.st[i]);
    const v = [...tx];
    if (xo) {
      if (v[i]) return;
      v[i] = v.filter(Boolean).length % 2 ? "O" : "X";
    } else {
      const k = [1, 3][f.el.filter((x) => x[0] === "b").indexOf(f.el[i])];
      v[k] = String(+v[k] + 1);
    }
    setSt(v);
  };
  const el: ReactNode[] = f.el.map(([k, was, x, y0, w, h, c], i) => {
    const y = y0 + 28,
      t = tx[i],
      cy = y + h / 2,
      g = h > 30 ? 4 : 1.5;
    if (k === "l")
      return (
        <text key={i} x={c ? x + w / 2 : x + 7} y={cy} className="t" textAnchor={c ? "middle" : undefined}>
          {t.trim()}
        </text>
      );
    if (k === "f")
      return (
        <g key={i}>
          <rect
            x={x + 3}
            y={y + g}
            width={w - 6}
            height={h - 2 * g}
            className={`fd ${st && t !== was ? "on" : ""}`}
          />
          <text x={x + 9} y={cy} className="t">
            {t}
          </text>
        </g>
      );
    return (
      <g
        key={i}
        className="gb"
        {...(live && {
          role: "button",
          tabIndex: 0,
          "aria-label": t || "زر فاضي",
          "data-gb": "",
          onClick: () => press(i),
          onKeyDown: (e: React.KeyboardEvent) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              press(i);
            }
          },
        })}
      >
        <rect x={x + 3} y={y + g} width={w - 6} height={h - 2 * g} rx="6" />
        <text x={x + w / 2} y={cy} className={`t ${xo ? "xo" : ""}`} textAnchor="middle">
          {t}
        </text>
      </g>
    );
  });
  return (
    <figure className="gui">
      <svg
        viewBox={`${-L} ${-T} ${W} ${H}`}
        style={{ maxWidth: an ? Math.round(W * 1.15) : f.w - 20 }}
        role="group"
        aria-label={`واجهة البرنامج: ${f.t}`}
      >
        <g className="win">
          <rect width={f.w} height={f.h} rx="9" className="bg" />
          <path className="tb" d={`M0 28V9a9 9 0 0 1 9-9H${f.w - 9}a9 9 0 0 1 9 9V28z`} />
          <path className="ln" d={`M0 28H${f.w}`} />
          <circle cx="15" cy="14" r="5.5" fill="#ff5f57" />
          <circle cx="32" cy="14" r="5.5" fill="#febc2e" />
          <circle cx="49" cy="14" r="5.5" fill="#28c840" />
          <text x={f.w / 2 + 14} y="14.5" className="t tt" textAnchor="middle">
            {f.t}
          </text>
          {el}
          <rect x=".5" y=".5" width={f.w - 1} height={f.h - 1} rx="8.5" className="ed" />
        </g>
        {an && (
          <g className="an">
            <path d={`M2 -5v-7H${f.w - 2}v7M${f.w / 2} -12v-5`} />
            <text x={f.w / 2} y="-24" textAnchor="middle">
              {f.fr}
            </text>
            {f.pn!.map(([y, h, l, n], i) => (
              <g key={i}>
                <path d={`M${f.w + 6} ${y + 31}h7v${h - 6}h-7M${f.w + 13} ${y + 28 + h / 2}h6`} />
                <text y={y + 28 + h / 2 - 6}>
                  <tspan x={f.w + 23}>{n ? n : l.split(" ")[0]}</tspan>
                  <tspan x={f.w + 23} dy="13">
                    {n ? l : "Layout"}
                  </tspan>
                </text>
              </g>
            ))}
            <path
              d={`M3 ${f.h + 10}H${f.w - 3}M8 ${f.h + 7}l-5 3 5 3M${f.w - 8} ${f.h + 7}l5 3 -5 3M-10 3V${f.h - 3}M-13 8l3 -5 3 5M-13 ${f.h - 8}l3 5 3 -5`}
            />
            <text x={f.w / 2} y={f.h + 20} textAnchor="middle">
              {f.w}
            </text>
            <text transform={`translate(-19 ${f.h / 2}) rotate(-90)`} textAnchor="middle">
              {f.h}
            </text>
          </g>
        )}
      </svg>
      {live && (
        <figcaption>
          {st ? (
            <button type="button" className="lk" onClick={() => setSt(null)}>
              رجّعها مثل أول
            </button>
          ) : xo ? (
            "اضغط أي مربع فاضي وجربها"
          ) : (
            "اضغط الزر وشوف وش يسوي البرنامج"
          )}
        </figcaption>
      )}
    </figure>
  );
}

/** تصحيح كل خطأ في سطره */
export const ErrSols = ({ list }: { list: { l: number; f: string; ex: string }[] }) => (
  <>
    {list.map((e, k) => (
      <div key={k} style={{ marginBottom: 10 }}>
        <b>السطر {e.l}</b>
        <pre className="ans good" dir="ltr">
          {e.f}
        </pre>
        {e.ex && (
          <p className="sm" style={{ margin: "4px 0 0" }}>
            <Rich>{e.ex}</Rich>
          </p>
        )}
      </div>
    ))}
  </>
);
