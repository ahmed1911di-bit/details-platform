import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { AsyncLocalStorage } from "node:async_hooks";
import postgres from "postgres";
import * as schema from "./schema";

const g = globalThis as unknown as {
  __details_db?: PostgresJsDatabase<typeof schema>;
  __details_sql?: ReturnType<typeof postgres>;
};

function connect() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL غير معرّف");
  // prepare:false يخلي الاتصال يشتغل مع مجمّعات الاتصالات مثل PgBouncer وNeon وSupabase
  g.__details_sql = postgres(url, {
    max: Number(process.env.DATABASE_POOL ?? 10),
    prepare: false,
    onnotice: () => {},
  });
  return drizzle(g.__details_sql, { schema });
}

/** عملية وحدة قابلة للتراجع: كل استدعاءات db داخلها تمشي في نفس المعاملة */
const scope = new AsyncLocalStorage<{ tx: Tx; label: string }>();
export const inOneTx = <T>(run: (box: { label: string }) => Promise<T>) =>
  (g.__details_db ??= connect()).transaction((tx) => {
    const box = { tx, label: "" };
    return scope.run(box, () => run(box));
  });
/** داخل عملية ما انحفظت للحين؟ اللي نقراه فيها ما ينعرض لغيرها */
export const inOp = () => !!scope.getStore();
export const nameOp = (label: string) => {
  const s = scope.getStore();
  if (s) s.label = label;
};

export const db = new Proxy({} as PostgresJsDatabase<typeof schema>, {
  get(_, k) {
    const real = (scope.getStore()?.tx ?? (g.__details_db ??= connect())) as PostgresJsDatabase<
      typeof schema
    >;
    const v = Reflect.get(real, k, real);
    return typeof v === "function" ? v.bind(real) : v;
  },
});
export const closeDb = () => g.__details_sql?.end();
export type Tx = Parameters<Parameters<PostgresJsDatabase<typeof schema>["transaction"]>[0]>[0];
export type Db = PostgresJsDatabase<typeof schema> | Tx;
export * from "./schema";
