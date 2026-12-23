import { migrate } from "drizzle-orm/postgres-js/migrator";
import { closeDb, db } from "../src/db";
await migrate(db as never, { migrationsFolder: "./drizzle" });
console.log("قاعدة البيانات محدّثة");
await closeDb();
