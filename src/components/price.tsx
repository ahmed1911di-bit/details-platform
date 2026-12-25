import { fdateS, sar } from "@/lib/fmt";
import { onSale, priceNow } from "@/lib/price";

/** السعر، وإذا فيه تخفيض ينشطب الأساسي ويطلع المخفض جنبه */
export function Price({
  c,
  until,
}: {
  c: { price: number; salePrice: number | null; saleUntil: string | null };
  until?: boolean;
}) {
  if (!onSale(c)) return <>{sar(c.price)}</>;
  return (
    <span className="sale">
      <span className="sr">السعر بعد التخفيض</span>
      {sar(priceNow(c))} <s aria-label={`بدل ${sar(c.price)}`}>{sar(c.price)}</s>
      {until && c.saleUntil && <span className="chip ok">لين {fdateS(c.saleUntil)}</span>}
    </span>
  );
}
