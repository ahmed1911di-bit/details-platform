/** اللي يقوله المتصفح عن نفسه (User-Agent). ما نخمن شي ما يعطيه: آيفون ما يقول أي موديل، وآبل وقوقل يثبتون رقم النظام */
export type Device = {
  kind: "phone" | "tablet" | "pc" | "?";
  kindT: string;
  os: string;
  br: string;
  /** وش نعرف وش ما نعرف عن الجهاز نفسه */
  about: string;
};
const v = (ua: string, re: RegExp, parts = 2) => {
  const m = re.exec(ua)?.[1]?.replace(/_/g, ".");
  return m ? ` ${m.split(".").slice(0, parts).join(".")}` : "";
};
export function deviceInfo(ua: string | null, name = ""): Device {
  // جهاز دخل قبل ما نحفظ التفاصيل: عندنا اسمه بس، وتكتمل أول ما يفتح الموقع منه
  if (!ua) {
    const [os = "", br = ""] = name.split(" — "),
      phone = /iPhone|Android/.test(os);
    return {
      kind: phone ? "phone" : os === "iPad" ? "tablet" : /Mac|Windows|Linux/.test(os) ? "pc" : "?",
      kindT: phone
        ? "جوال"
        : os === "iPad"
          ? "آيباد"
          : /Mac|Windows|Linux/.test(os)
            ? "كمبيوتر"
            : "غير معروف",
      os: os || "غير معروف",
      br: br || "غير معروف",
      about: "باقي التفاصيل تطلع أول ما يفتح الموقع من هذا الجهاز مرة ثانية.",
    };
  }
  const br = /Edg(?:iOS|A)?\//.test(ua)
    ? `Edge${v(ua, /Edg(?:iOS|A)?\/([\d.]+)/, 1)}`
    : /SamsungBrowser/.test(ua)
      ? `Samsung Internet${v(ua, /SamsungBrowser\/([\d.]+)/, 1)}`
      : /OPR\//.test(ua)
        ? `Opera${v(ua, /OPR\/([\d.]+)/, 1)}`
        : /Firefox|FxiOS/.test(ua)
          ? `Firefox${v(ua, /(?:Firefox|FxiOS)\/([\d.]+)/, 1)}`
          : /Chrome|CriOS/.test(ua)
            ? `Chrome${v(ua, /(?:Chrome|CriOS)\/([\d.]+)/, 1)}`
            : /Safari/.test(ua)
              ? `Safari${v(ua, /Version\/([\d.]+)/)}`
              : /iPhone|iPad/.test(ua)
                ? "من داخل تطبيق أو أيقونة الشاشة الرئيسية"
                : "غير معروف";
  if (/iPhone|iPod/.test(ua))
    return {
      kind: "phone",
      kindT: "جوال",
      os: `iOS${ios(ua)}`,
      br,
      about: "آيفون. آبل ما تعطي المتصفح أي موديل.",
    };
  if (/iPad/.test(ua))
    return {
      kind: "tablet",
      kindT: "آيباد",
      os: `iPadOS${ios(ua)}`,
      br,
      about: "آيباد. آبل ما تعطي المتصفح أي موديل.",
    };
  if (/Android/.test(ua)) {
    // «Android 10; K» قيمة ثابتة يحطها Chrome للكل، مو رقم الجهاز
    const m = /Android ([\d.]+); (?:[a-z]{2}-[a-z]{2}; )?([^;)]+?)(?: Build|\)|;)/i.exec(ua),
      fake = !m || m[2].trim() === "K",
      tab = !/Mobile/.test(ua);
    return {
      kind: tab ? "tablet" : "phone",
      kindT: tab ? "تابلت" : "جوال",
      os: fake ? "Android" : `Android ${m[1]}`,
      br,
      about: fake ? "أندرويد. المتصفح ما يعطي اسم الجهاز." : `أندرويد، واسمه عند المتصفح ${m[2].trim()}.`,
    };
  }
  if (/Windows/.test(ua))
    return {
      kind: "pc",
      kindT: "كمبيوتر",
      os: /NT 10/.test(ua) ? "Windows 10 أو 11" : "Windows",
      br,
      about: "كمبيوتر ويندوز. المتصفح ما يفرق بين 10 و11.",
    };
  if (/Mac OS X/.test(ua))
    return {
      kind: "pc",
      kindT: "كمبيوتر أو آيباد",
      os: "macOS أو iPadOS",
      br,
      about: "ماك، أو آيباد لأن سفاري فيه يعرّف نفسه كماك.",
    };
  if (/CrOS/.test(ua)) return { kind: "pc", kindT: "كمبيوتر", os: "ChromeOS", br, about: "كروم بوك." };
  if (/Linux/.test(ua)) return { kind: "pc", kindT: "كمبيوتر", os: "Linux", br, about: "كمبيوتر لينكس." };
  return { kind: "?", kindT: "غير معروف", os: "غير معروف", br, about: "المتصفح ما عرّف بنفسه." };
}
/** من iOS 26 آبل ثبتت رقم النظام على 18، ورقم سفاري هو الصحيح */
const ios = (ua: string) => {
  const s = /Version\/(\d+)(?:\.(\d+))?/.exec(ua);
  return s && +s[1] >= 26 ? ` ${s[1]}${s[2] ? `.${s[2]}` : ""}` : v(ua, /OS ([\d_]+) like/);
};
