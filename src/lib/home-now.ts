import { cookies } from "next/headers";
import { cache } from "react";
import { realUser } from "./auth";
import { can } from "./perms";
import { getSettings, homeExtra } from "./settings";

/** إعدادات الموقع زي ما يشوفها الزائر. ولو المدير فاتح «معاينة قبل الحفظ» يشوف مسودته هو بس */
export const siteNow = cache(async () => {
  const s = await getSettings();
  if (!(await cookies()).has("home-draft") || !can(await realUser(), "settings"))
    return { ...s, draft: false };
  const { draft } = await homeExtra();
  return draft
    ? { ...s, site: { ...s.site, ...draft.site }, home: draft.home, draft: true }
    : { ...s, draft: false };
});
