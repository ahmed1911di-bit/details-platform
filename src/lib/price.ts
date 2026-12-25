import { today } from "./fmt";

type P = { price: number; salePrice: number | null; saleUntil: string | null };
/** فيه تخفيض شغال الحين؟ يوقف لحاله بعد آخر يوم */
export const onSale = (c: P) =>
  c.salePrice !== null && c.salePrice < c.price && (!c.saleUntil || c.saleUntil >= today());
/** السعر اللي يدفعه الطالب الحين */
export const priceNow = (c: P) => (onSale(c) ? c.salePrice! : c.price);
