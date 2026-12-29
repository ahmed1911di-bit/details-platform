"use client";
import { ago, fdatetime } from "@/lib/fmt";
import { deviceInfo } from "@/lib/device";
import { call, Confirm, useAct } from "./client";
import { Ic } from "./ui";
import { useState } from "react";

export type DeviceRow = {
  id: string;
  name: string;
  ua: string | null;
  city: string | null;
  first: string;
  last: string;
  /** جلسته شغالة: ما يحتاج يسجل دخوله */
  live: boolean;
  cur?: boolean;
};
/** جهاز واحد بكل اللي نعرفه عنه. userId: من لوحة التحكم */
export function DeviceCard({ d, userId }: { d: DeviceRow; userId?: string }) {
  const [ask, setAsk] = useState(false),
    { busy, run } = useAct(),
    i = deviceInfo(d.ua, d.name),
    rows: [string, React.ReactNode][] = [
      ["نوع الجهاز", i.kindT],
      ["النظام", <bdi key="o">{i.os}</bdi>],
      ["المتصفح", <bdi key="b">{i.br}</bdi>],
      ["أول دخول", fdatetime(d.first)],
      ["آخر استخدام", `${fdatetime(d.last)} (${ago(d.last)})`],
      ["المدينة التقريبية", d.city ?? "ما وصلتنا"],
      [
        "رقم الجهاز عندنا",
        <bdi key="i" className="mono">
          {d.id.slice(0, 8).toUpperCase()}
        </bdi>,
      ],
    ];
  return (
    <details className="devc">
      <summary>
        <span className="tic t-video">
          <Ic n={i.kind === "phone" || i.kind === "tablet" ? "phone" : "pc"} />
        </span>
        <span className="devt">
          <b>
            <bdi>{d.name}</bdi>
          </b>
          <small suppressHydrationWarning>آخر استخدام {ago(d.last)}</small>
        </span>
        <span className={`chip ${d.live ? "ok" : ""}`}>
          {d.cur ? "هذا الجهاز" : d.live ? "داخل الحين" : "مسجل خروج"}
        </span>
        <span className="chev">
          <Ic n="chev" />
        </span>
      </summary>
      <div className="devb">
        <dl className="kv" suppressHydrationWarning>
          {rows.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd suppressHydrationWarning>{v}</dd>
            </div>
          ))}
        </dl>
        <p className="xs mut" style={{ margin: "10px 0" }}>
          {i.about}
        </p>
        {!d.cur && (
          <button type="button" className={`btn danger ${busy ? "busy" : ""}`} onClick={() => setAsk(true)}>
            <Ic n="logout" /> {userId ? "طلّعه من هذا الجهاز" : "سجّل خروجه وشيله"}
          </button>
        )}
      </div>
      {ask && (
        <Confirm
          title="تسجيل خروج الجهاز"
          text={
            <>
              يطلع حساب{userId ? " الطالب" : "ك"} من <bdi>{d.name}</bdi> على طول، ويحتاج كلمة المرور ورمز عشان
              يدخل منه مرة ثانية.
            </>
          }
          yes="سجّل خروجه"
          busy={busy}
          onClose={() => setAsk(false)}
          onYes={async () => {
            const r = await run(
              () => (userId ? call("deviceDrop", { userId, id: d.id }) : call("deviceRemove", { id: d.id })),
              "طلع الجهاز من الحساب",
            );
            if (r) setAsk(false);
          }}
        />
      )}
    </details>
  );
}
