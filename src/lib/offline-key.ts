/** معرّف المقطع المحمّل: رقم الدرس، ومعه رقم الفيديو لو كان فيديو حل داخل اختبار */
const ID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
export const VKEY = new RegExp(`^${ID}(_${ID})?$`);
export const vkey = (itemId: string, mediaId?: string) => (mediaId ? `${itemId}_${mediaId}` : itemId);
export const unkey = (k: string) => {
  const [itemId, mediaId = null] = k.split("_");
  return { itemId, mediaId };
};
/** مقطع في خانة: معرّفه واسم مجلده */
export type Piece = { k: string; f: string };
