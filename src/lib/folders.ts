/** المجلدات مستويين: مجلد رئيسي (Part 1)، وداخله مجلدات (شرح التشابتر، اللابات) */
export type FolderRow = { id: string; name: string; parentId: string | null };
/** ترتيب العرض: كل مجلد رئيسي وبعده اللي داخله. اللي ضاع أبوه يصير رئيسي */
export function flatFolders<T extends FolderRow>(l: T[]): T[] {
  const ids = new Set(l.map((f) => f.id)),
    top = l
      .filter((f) => !f.parentId || !ids.has(f.parentId))
      .map((f) => (f.parentId ? { ...f, parentId: null } : f));
  return top.flatMap((f) => [f, ...l.filter((k) => k.parentId === f.id)]);
}
/** الاسم مع المجلد اللي فوقه، عشان ما تتشابه الأسماء في القوائم */
export const folderPath = (f: FolderRow, l: FolderRow[]) => {
  const p = f.parentId && l.find((x) => x.id === f.parentId);
  return p ? `${p.name} › ${f.name}` : f.name;
};
