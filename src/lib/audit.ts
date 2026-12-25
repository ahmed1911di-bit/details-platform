import { auditLog, db, nameOp, type Db } from "@/db";
type Actor = { id: string; name: string | null; role: string } | null;
export const actorName = (a: Actor) =>
  !a
    ? "النظام"
    : a.role === "admin"
      ? a.name || "المدير"
      : `${a.name || "مساعد"}${a.role === "assistant" ? " (مساعد)" : ""}`;
export const audit = (a: Actor, action: string, target = "", tx: Db = db) => {
  nameOp(target ? `${action}: ${target}` : action);
  return tx.insert(auditLog).values({ actorId: a?.id ?? null, actorName: actorName(a), action, target });
};
