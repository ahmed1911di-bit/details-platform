import { call } from "../client";

/** نصغر الصورة في المتصفح قبل الرفع: صورة الجوال 4 MB تصير أقل من 300 KB */
async function shrink(f: Blob): Promise<string> {
  const b = await createImageBitmap(f, { imageOrientation: "from-image" }).catch(() => null);
  if (!b) throw new Error("ما قدرنا نفتح الصورة. جرّب PNG أو JPG.");
  const k = Math.min(1, 1600 / Math.max(b.width, b.height)),
    c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(b.width * k));
  c.height = Math.max(1, Math.round(b.height * k));
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff"; // خلفية الصور الشفافة
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(b, 0, 0, c.width, c.height);
  const blob = (t: string, q: number) => new Promise<Blob | null>((ok) => c.toBlob(ok, t, q));
  let o = await blob("image/webp", 0.86);
  if (o?.type !== "image/webp") o = await blob("image/jpeg", 0.88); // Safari القديم
  if (!o) throw new Error("ما قدرنا نجهز الصورة. جرّب صورة ثانية.");
  const u = new Uint8Array(await o.arrayBuffer());
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}
/** يصغرها ويرفعها، ويرجع رقمها */
export const upPic = async (f: Blob) => (await call("picUp", { b64: await shrink(f) })).id;
