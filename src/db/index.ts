import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const g = globalThis as unknown as { __details_db?: PostgresJsDatabase<typeof schema>; __details_sql?: ReturnType<typeof postgres> };

function connect() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL غير معرّف");
  // prepare:false يخلي الاتصال يشتغل مع مجمّعات الاتصالات مثل PgBouncer وNeon وSupabase
  g.__details_sql = postgres(url, { max: Number(process.env.DATABASE_POOL ?? 10), prepare: false, onnotice: () => {} });
  return drizzle(g.__details_sql, { schema });
}

export const db = new Proxy({} as PostgresJsDatabase<typeof schema>, {
  get(_, k) {
    const real = (g.__details_db ??= connect());
    const v = Reflect.get(real, k, real);
    return typeof v === "function" ? v.bind(real) : v;
  },
});
export const closeDb = () => g.__details_sql?.end();
export type Tx = Parameters<Parameters<PostgresJsDatabase<typeof schema>["transaction"]>[0]>[0];
export type Db = PostgresJsDatabase<typeof schema> | Tx;
export * from "./schema";
