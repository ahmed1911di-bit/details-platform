"use client";
import { useState, type ReactNode } from "react";
import { fdatetime } from "@/lib/fmt";
import { HOME_SECS, HOME_TEXT, PATH_ICONS, type Home, type HomeSec, type Row } from "@/lib/home";
import { HERO } from "@/lib/labels";
import type { HomeEdit } from "@/lib/settings";
import { call, Confirm, Switch, toast, useAct } from "../client";
import { navStart } from "../nav";
import { Bd, Ic, TypeIcon } from "../ui";
import { upPic } from "./pic";
import { MediaPicker, type AssetLite } from "./upload";

const move = <T,>(l: T[], i: number, by: number) => {
  const n = [...l],
    [x] = n.splice(i, 1);
  n.splice(i + by, 0, x);
  return n;
};
/** سهمين لتغيير الترتيب، يشتغلون بالجوال ولوحة المفاتيح */
export function Arrows({ i, n, go, name }: { i: number; n: number; go: (by: number) => void; name: string }) {
  return (
    <span className="arw">
      <button type="button" data-dirty="1" disabled={!i} onClick={() => go(-1)} aria-label={`ارفع ${name}`}>
        <Ic n="up" />
      </button>
      <button
        type="button"
        data-dirty="1"
        disabled={i === n - 1}
        onClick={() => go(1)}
        aria-label={`نزّل ${name}`}
      >
        <Ic n="down" />
      </button>
    </span>
  );
}
/** أسطر القسم: عنوان وشرح. فاضية = الكلام الأساسي */
function Lines({
  v,
  base,
  set,
  max = 8,
  icons,
}: {
  v: Row[];
  base: Row[];
  set: (r: Row[]) => void;
  max?: number;
  icons?: boolean;
}) {
  const l = v.length ? v : base;
  return (
    <div className="hl">
      {l.map((x, i) => (
        <div className="hlr" key={i}>
          <div className="row">
            {icons ? <TypeIcon t={PATH_ICONS[i]} /> : <b className="hln">{i + 1}</b>}
            <span className="sp" />
            <Arrows i={i} n={l.length} name={x.t || `السطر ${i + 1}`} go={(by) => set(move(l, i, by))} />
            {l.length > 1 && (
              <button
                type="button"
                className="btn icon danger"
                data-dirty="1"
                onClick={() => set(l.filter((_, k) => k !== i))}
                aria-label={`احذف ${x.t || `السطر ${i + 1}`}`}
              >
                <Ic n="trash" />
              </button>
            )}
          </div>
          <input
            value={x.t}
            required
            maxLength={60}
            aria-label={`عنوان السطر ${i + 1}`}
            onChange={(e) => set(l.map((y, k) => (k === i ? { ...y, t: e.target.value } : y)))}
          />
          <textarea
            value={x.d}
            rows={2}
            maxLength={200}
            aria-label={`شرح السطر ${i + 1}`}
            onChange={(e) => set(l.map((y, k) => (k === i ? { ...y, d: e.target.value } : y)))}
          />
        </div>
      ))}
      <div className="row">
        {l.length < max && (
          <button type="button" className="btn" data-dirty="1" onClick={() => set([...l, { t: "", d: "" }])}>
            <Ic n="plus" /> سطر
          </button>
        )}
        {v.length > 0 && (
          <button type="button" className="btn" data-dirty="1" onClick={() => set([])}>
            <Ic n="undo" /> رجّع الكلام الأساسي
          </button>
        )}
      </div>
    </div>
  );
}
function Fold({ t, sub, open, children }: { t: string; sub: string; open?: boolean; children: ReactNode }) {
  return (
    <details className="card fold1" open={open}>
      <summary>
        <span style={{ flex: 1 }}>
          <b>{t}</b>
          <small className="mut" style={{ display: "block" }}>
            <Bd>{sub}</Bd>
          </small>
        </span>
        <span className="chev">
          <Ic n="chev" />
        </span>
      </summary>
      <div className="form" style={{ paddingTop: 14 }}>
        {children}
      </div>
    </details>
  );
}
type C = { id: string; name: string };
export function HomeForm({
  now,
  draft,
  past,
  assets,
  courses,
  counts,
}: {
  now: HomeEdit;
  draft: HomeEdit | null;
  past: { at: string; by: string }[];
  assets: AssetLite[];
  courses: C[];
  counts: { says: number; faq: number };
}) {
  const [v, setV] = useState(draft ?? now),
    [go, setGo] = useState(false),
    [back, setBack] = useState<{ at: string; by: string } | null>(null),
    [up, setUp] = useState(false),
    [ed, setEd] = useState<HomeSec | null>(null),
    { busy, run } = useAct(),
    { site: s, home: h } = v,
    // ما عدّل شيء؟ ما فيه شيء جديد يشوفه
    edited = JSON.stringify(v) !== JSON.stringify(now);
  const S = (x: Partial<HomeEdit["site"]>) => setV({ ...v, site: { ...s, ...x } }),
    H = (x: Partial<Home>) => setV({ ...v, home: { ...h, ...x } }),
    on = (k: HomeSec) => !h.off.includes(k),
    list = [...courses].sort((a, b) => {
      const n = (x: C) => (h.courses.includes(x.id) ? h.courses.indexOf(x.id) : 1e3 + courses.indexOf(x));
      return n(a) - n(b);
    });
  // قسم شغال بس ما عنده شي يعرضه
  const empty = (k: HomeSec) =>
    (k === "says" && !counts.says) || (k === "faq" && !counts.faq) || (k === "about" && !s.aboutShort.trim());
  const editor: Partial<Record<HomeSec, ReactNode>> = {
    steps: <Lines v={h.steps} base={HOME_TEXT.steps} set={(steps) => H({ steps })} />,
    path: <Lines v={h.path} base={HOME_TEXT.path} set={(path) => H({ path })} max={4} icons />,
    join: <Lines v={h.join} base={HOME_TEXT.join} set={(join) => H({ join })} />,
    about: (
      <label>
        النبذة
        <textarea
          value={s.aboutShort}
          rows={3}
          maxLength={500}
          onChange={(e) => S({ aboutShort: e.target.value })}
        />
      </label>
    ),
    last: (
      <>
        <label>
          الكلام
          <input
            value={h.last.d}
            maxLength={160}
            placeholder={HOME_TEXT.last}
            onChange={(e) => H({ last: { ...h.last, d: e.target.value } })}
          />
        </label>
        <label>
          كلام الزر
          <input
            value={h.last.btn}
            maxLength={30}
            placeholder={h.hero.btn || HOME_TEXT.btn}
            onChange={(e) => H({ last: { ...h.last, btn: e.target.value } })}
          />
        </label>
      </>
    ),
    courses: (
      <div>
        <b>ترتيب المواد</b>
        <p className="xs mut" style={{ margin: "0 0 6px" }}>
          المادة اللي تخفيها هنا تختفي من الرئيسية بس، وصفحتها تبقى شغالة.
        </p>
        {list.map((c, i) => (
          <div className="hsr" key={c.id}>
            <Arrows
              i={i}
              n={list.length}
              name={c.name}
              go={(by) => H({ courses: move(list, i, by).map((x) => x.id) })}
            />
            <span className="hsn">
              <Bd>{c.name}</Bd>
            </span>
            <Switch
              on={!h.noCourse.includes(c.id)}
              label={`إظهار ${c.name} في الرئيسية`}
              set={(x) => H({ noCourse: x ? h.noCourse.filter((y) => y !== c.id) : [...h.noCourse, c.id] })}
            />
          </div>
        ))}
      </div>
    ),
  };
  return (
    <>
      {draft && (
        <div className="alert info sm row">
          <span style={{ flex: "1 1 220px" }}>
            هذي مسودتك اللي عاينتها، وما انحفظت للحين. الزوار يشوفون النسخة القديمة.
          </span>
          <button
            type="button"
            className="btn"
            onClick={async () => {
              if (await run(() => call("homeDraft", { to: "drop" }), "انحذفت المسودة")) setV(now);
            }}
          >
            احذف المسودة
          </button>
        </div>
      )}
      <form
        className="stackg"
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => call("homeSave", v), "انحفظت الصفحة الرئيسية");
        }}
      >
        <Fold t="أول الصفحة" sub="العنوان والكلام والأزرار والصورة أو المقطع">
          <label>
            العنوان الكبير (السطر الثاني يطلع ملوّن)
            <textarea
              value={s.heroTitle}
              rows={2}
              style={{ minHeight: 0 }}
              maxLength={80}
              placeholder={HERO.title}
              onChange={(e) => S({ heroTitle: e.target.value })}
            />
          </label>
          <label>
            الكلام اللي تحته
            <textarea
              value={s.heroText}
              rows={2}
              maxLength={300}
              placeholder={HERO.text}
              onChange={(e) => S({ heroText: e.target.value })}
            />
          </label>
          <div className="grid g2" style={{ gap: 12 }}>
            <label>
              كلام الزر الأساسي
              <input
                value={h.hero.btn}
                maxLength={30}
                placeholder={HOME_TEXT.btn}
                onChange={(e) => H({ hero: { ...h.hero, btn: e.target.value } })}
              />
            </label>
            <label>
              وين يودي؟
              <input
                value={h.hero.to}
                dir="ltr"
                maxLength={300}
                placeholder="#courses"
                onChange={(e) => H({ hero: { ...h.hero, to: e.target.value } })}
              />
              <span className="xs mut">
                فاضي = ينزل للمواد. أو حط رابط كامل، أو صفحة داخل الموقع زي ‎/about
              </span>
            </label>
          </div>
          <div className="row">
            <Switch
              on={h.hero.free}
              set={(free) => H({ hero: { ...h.hero, free } })}
              label="إظهار زر الدرس المجاني"
            />{" "}
            إظهار زر الدرس المجاني
          </div>
          <label>
            السطر الصغير تحت الأزرار
            <input
              value={h.hero.line}
              maxLength={100}
              placeholder={HOME_TEXT.line}
              onChange={(e) => H({ hero: { ...h.hero, line: e.target.value } })}
            />
          </label>
          <div>
            <b style={{ display: "block", marginBottom: 8 }}>الصورة اللي جنب الكلام</b>
            {h.hero.pic && (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="hpv" src={`/api/pic/${h.hero.pic}`} alt="الصورة المختارة" />
            )}
            <div className="row">
              <label className={`btn ${up ? "busy" : ""}`}>
                <Ic n="upload" /> {h.hero.pic ? "غيّر الصورة" : "ارفع صورة"}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  hidden
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (!f) return;
                    setUp(true);
                    try {
                      const pic = await upPic(f);
                      setV((x) => ({ ...x, home: { ...x.home, hero: { ...x.home.hero, pic } } }));
                    } catch (x) {
                      toast((x as Error).message, true);
                    } finally {
                      setUp(false);
                    }
                  }}
                />
              </label>
              {h.hero.pic && (
                <button
                  type="button"
                  className="btn"
                  data-dirty="1"
                  onClick={() => H({ hero: { ...h.hero, pic: "" } })}
                >
                  رجّع الرسمة الأساسية
                </button>
              )}
            </div>
          </div>
          <MediaPicker
            kind="video"
            label="المقطع التعريفي"
            value={s.introMediaId}
            onChange={(introMediaId) => S({ introMediaId })}
            assets={assets}
          />
          {s.introMediaId && (
            <div className="opts2" role="radiogroup" aria-label="مكان المقطع">
              {(
                [
                  ["top", "مكان الصورة", "المقطع يطلع بدل الصورة"],
                  ["own", "قسم لحاله", "تبقى الصورة، والمقطع تحتها"],
                ] as const
              ).map(([k, t, d]) => (
                <button
                  type="button"
                  role="radio"
                  data-dirty="1"
                  key={k}
                  aria-checked={s.introAt === k}
                  onClick={() => S({ introAt: k })}
                >
                  <b>{t}</b>
                  <small>{d}</small>
                </button>
              ))}
            </div>
          )}
        </Fold>

        <Fold t="الأقسام وترتيبها" sub="رتّب، وأخفِ، وعدّل كلام كل قسم">
          <div>
            {h.order.map((k, i) => (
              <div className={`hs ${on(k) ? "" : "no"}`} key={k}>
                <div className="hsr">
                  <Arrows
                    i={i}
                    n={h.order.length}
                    name={HOME_SECS[k].label}
                    go={(by) => H({ order: move(h.order, i, by) })}
                  />
                  <button
                    type="button"
                    className="hsn"
                    aria-expanded={ed === k}
                    onClick={() => setEd(ed === k ? null : k)}
                  >
                    <b>{HOME_SECS[k].label}</b>
                    {(HOME_SECS[k].note || empty(k)) && (
                      <small className={empty(k) && on(k) ? "warnt" : "mut"}>
                        {empty(k) && on(k) ? "ما يطلع الحين، لأنه فاضي" : HOME_SECS[k].note}
                      </small>
                    )}
                    <Ic n="edit" />
                  </button>
                  <Switch
                    on={on(k)}
                    label={`إظهار ${HOME_SECS[k].label}`}
                    set={(x) => H({ off: x ? h.off.filter((y) => y !== k) : [...h.off, k] })}
                  />
                </div>
                {ed === k && (
                  <div className="hse form">
                    <label>
                      عنوان القسم
                      <input
                        value={h.titles[k] ?? ""}
                        maxLength={60}
                        placeholder={HOME_SECS[k].title || "مين يشرح؟"}
                        onChange={(e) => H({ titles: { ...h.titles, [k]: e.target.value } })}
                      />
                    </label>
                    {editor[k]}
                  </div>
                )}
              </div>
            ))}
          </div>
        </Fold>

        <Fold
          t="شريط إعلان فوق الصفحة"
          sub={h.bar.on && h.bar.text ? `شغال: ${h.bar.text}` : "مقفل. ينفع لخصم أو موعد أو درس جديد"}
        >
          <div className="row">
            <Switch on={h.bar.on} set={(x) => H({ bar: { ...h.bar, on: x } })} label="تشغيل الشريط" /> تشغيل
            الشريط
          </div>
          <label>
            الكلام
            <input
              value={h.bar.text}
              maxLength={160}
              placeholder="نزل شرح Chapter 7"
              onChange={(e) => H({ bar: { ...h.bar, text: e.target.value } })}
            />
          </label>
          <div className="grid g2" style={{ gap: 12 }}>
            <label>
              رابط (اختياري)
              <input
                value={h.bar.url}
                dir="ltr"
                maxLength={300}
                placeholder="/courses/java2"
                onChange={(e) => H({ bar: { ...h.bar, url: e.target.value } })}
              />
            </label>
            <label>
              كلام الرابط
              <input
                value={h.bar.label}
                maxLength={30}
                placeholder="التفاصيل"
                onChange={(e) => H({ bar: { ...h.bar, label: e.target.value } })}
              />
            </label>
            <label>
              آخر يوم يطلع فيه
              <input
                type="date"
                value={h.bar.until}
                onChange={(e) => H({ bar: { ...h.bar, until: e.target.value } })}
              />
              <span className="xs mut">فاضي = يبقى لين توقفه</span>
            </label>
          </div>
        </Fold>

        <Fold t="آخر الموقع" sub="الكلام والروابط اللي تطلع أسفل كل الصفحات">
          <label>
            الكلام
            <textarea
              value={h.foot.text}
              rows={2}
              maxLength={300}
              placeholder={HOME_TEXT.foot}
              onChange={(e) => H({ foot: { ...h.foot, text: e.target.value } })}
            />
          </label>
          <div className="row">
            <Switch
              on={h.foot.social}
              set={(social) => H({ foot: { ...h.foot, social } })}
              label="إظهار حسابات التواصل"
            />{" "}
            إظهار حسابات التواصل (من تبويب «بياناتي والتواصل»)
          </div>
          {h.foot.links.map((x, i) => (
            <div className="row" key={i} style={{ flexWrap: "nowrap" }}>
              <input
                value={x.t}
                required
                maxLength={40}
                placeholder="الاسم"
                aria-label={`اسم الرابط ${i + 1}`}
                onChange={(e) =>
                  H({
                    foot: {
                      ...h.foot,
                      links: h.foot.links.map((y, k) => (k === i ? { ...y, t: e.target.value } : y)),
                    },
                  })
                }
              />
              <input
                value={x.u}
                required
                dir="ltr"
                placeholder="https://"
                aria-label={`الرابط ${i + 1}`}
                onChange={(e) =>
                  H({
                    foot: {
                      ...h.foot,
                      links: h.foot.links.map((y, k) => (k === i ? { ...y, u: e.target.value } : y)),
                    },
                  })
                }
              />
              <button
                type="button"
                className="btn icon danger"
                data-dirty="1"
                aria-label={`احذف الرابط ${i + 1}`}
                onClick={() => H({ foot: { ...h.foot, links: h.foot.links.filter((_, k) => k !== i) } })}
              >
                <Ic n="trash" />
              </button>
            </div>
          ))}
          {h.foot.links.length < 6 && (
            <div>
              <button
                type="button"
                className="btn"
                data-dirty="1"
                onClick={() => H({ foot: { ...h.foot, links: [...h.foot.links, { t: "", u: "" }] } })}
              >
                <Ic n="plus" /> رابط
              </button>
            </div>
          )}
        </Fold>

        <Fold t="قوقل ومشاركة الرابط" sub="الاسم والوصف اللي يطلعون في البحث والواتساب">
          <label>
            اسم الصفحة
            <input
              value={h.seo.title}
              maxLength={60}
              placeholder={HOME_TEXT.seo.title}
              onChange={(e) => H({ seo: { ...h.seo, title: e.target.value } })}
            />
          </label>
          <label>
            الوصف
            <textarea
              value={h.seo.desc}
              rows={2}
              maxLength={160}
              placeholder={HOME_TEXT.seo.desc}
              onChange={(e) => H({ seo: { ...h.seo, desc: e.target.value } })}
            />
          </label>
          <div className="gpv" aria-label="شكلها في البحث">
            <b>{h.seo.title || HOME_TEXT.seo.title}</b>
            <span>{h.seo.desc || HOME_TEXT.seo.desc}</span>
          </div>
        </Fold>

        <div className="row">
          {edited && (
            <button
              type="button"
              className={`btn big ${go ? "busy" : ""}`}
              onClick={async (e) => {
                const f = e.currentTarget.form!;
                if (!f.reportValidity()) return;
                setGo(true);
                try {
                  await call("homePreview", v);
                  navStart();
                  // ما نبي المتصفح يسأل «تطلع بدون حفظ؟»: المسودة انحفظت
                  window.dispatchEvent(new Event("drafted"));
                  window.location.assign("/");
                } catch (x) {
                  toast((x as Error).message, true);
                  setGo(false);
                }
              }}
            >
              <Ic n="eye" /> شوفها
            </button>
          )}
          <button className={`btn pri big ${busy ? "busy" : ""}`}>حفظ</button>
        </div>
      </form>

      <details className="card fold1">
        <summary>
          <span style={{ flex: 1 }}>
            <b>النسخ السابقة</b>
            <small className="mut" style={{ display: "block" }}>
              نحفظ لك آخر 8 نسخ، وترجع لأي وحدة منها
            </small>
          </span>
          <span className="chev">
            <Ic n="chev" />
          </span>
        </summary>
        <div style={{ paddingTop: 8 }}>
          {past.map((x) => (
            <div className="uline" key={x.at}>
              <span style={{ flex: "1 1 180px" }}>
                قبل تعديل {fdatetime(x.at)}
                <small className="mut" style={{ display: "block" }}>
                  <Bd>{x.by}</Bd>
                </small>
              </span>
              <button type="button" className="btn" onClick={() => setBack(x)}>
                ارجع لها
              </button>
            </div>
          ))}
          <div className="uline">
            <span style={{ flex: "1 1 180px" }}>الشكل الأساسي للموقع</span>
            <button type="button" className="btn" onClick={() => setBack({ at: "", by: "" })}>
              ارجع له
            </button>
          </div>
        </div>
      </details>
      {back && (
        <Confirm
          title="رجوع لنسخة سابقة"
          text={
            back.at
              ? "تصير هي اللي يشوفها الزوار على طول. ونسختك الحالية تنحفظ هنا مع النسخ السابقة."
              : "يرجع كلام الصفحة وترتيبها مثل أول ما انعمل الموقع. ونسختك الحالية تنحفظ هنا مع النسخ السابقة."
          }
          yes="ارجع لها"
          busy={busy}
          onClose={() => setBack(null)}
          onYes={async () => {
            if (await run(() => call("homeRestore", { at: back.at }), "رجعت النسخة"))
              window.location.reload();
          }}
        />
      )}
    </>
  );
}
