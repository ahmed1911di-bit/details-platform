import { closeDb } from "../src/db";
import { runJobs } from "../src/lib/jobs";
console.log(await runJobs());
await closeDb();
