/**
 * نقاط الربط اللي ما لها باك إند للحين.
 *
 * كل دالة هنا ترجع `not-connected` لين يكتبها مبرمج الباك إند.
 * الواجهة تعرض لكل نتيجة حالتها، وما تقول للطالب إن شيئًا انحفظ وهو ما انحفظ.
 */
export type Outcome =
  | { state: "done" } // انحفظ في الخادم فعلًا
  | { state: "not-connected" } // ما فيه خادم لها للحين
  | { state: "failed"; message: string }; // الخادم رفض أو انقطع الاتصال

export const NOT_CONNECTED: Outcome = { state: "not-connected" };
