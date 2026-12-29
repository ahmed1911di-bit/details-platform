"use client";
import { call, useAct } from "../client";
import { Ic } from "../ui";

export type HideKind = "section" | "folder" | "item" | "plan";
const WORD = {
  section: ["القسم وكل اللي داخله مخفي عن الطلاب", "رجع القسم للطلاب"],
  folder: ["المجلد وكل اللي داخله مخفي عن الطلاب", "رجع المجلد للطلاب"],
  item: ["صار مخفي عن الطلاب", "رجع للطلاب"],
  plan: ["صارت الخطة مخفية عن الطلاب", "رجعت الخطة للطلاب"],
} as const;
/** العين: مفتوحة = الطالب يشوفه، ومشطوبة = مخفي */
export function HideBtn({
  kind,
  id,
  name,
  hidden,
  tab,
  set,
}: {
  kind: HideKind;
  id: string;
  name: string;
  hidden: boolean;
  /** تبويب، مو قسم */
  tab?: boolean;
  set?: (hidden: boolean) => void;
}) {
  const { busy, run } = useAct();
  return (
    <button
      type="button"
      className={`btn icon hideb ${hidden ? "on" : ""} ${busy ? "busy" : ""}`}
      aria-pressed={hidden}
      aria-label={`${hidden ? "إظهار" : "إخفاء"} ${name}`}
      title={hidden ? "مخفي. اضغط عشان يرجع للطلاب" : "إخفاء عن الطلاب"}
      onClick={async () => {
        set?.(!hidden);
        const ok = await run(
          () => call("contentHide", { kind, ids: [id], hidden: !hidden }),
          tab
            ? hidden
              ? "رجع التبويب للطلاب"
              : "التبويب وكل أقسامه مخفية عن الطلاب"
            : WORD[kind][hidden ? 1 : 0],
        );
        if (!ok) set?.(hidden);
      }}
    >
      <Ic n={hidden ? "eyeoff" : "eye"} />
    </button>
  );
}
export const HiddenChip = ({ own }: { own: boolean }) => (
  <span className="chip warn hidc">{own ? "مخفي" : "مخفي مع اللي فوقه"}</span>
);
