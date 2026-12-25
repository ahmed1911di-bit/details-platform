/** فيديو تعريفي «نموذج» لكل مادة ما عندها فيديو تعريف (مرة وحدة، وما يشتغل في الإنتاج). المدير يستبدله من صفحة المادة */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { courses, db, mediaAssets, settings } from "../src/db";
import { env, isProd } from "../src/lib/env";
import { transcode } from "../src/lib/media";

const SEC = 7;
export async function applyIntros() {
  const K = "introsV1";
  if (isProd() || env.video() !== "local" || (await db.select().from(settings).where(eq(settings.key, K)))[0])
    return;
  const root = path.resolve(env.storageDir());
  mkdirSync(path.join(root, "incoming"), { recursive: true });
  for (const c of await db.select().from(courses)) {
    const n = /^java-([123])$/.exec(c.slug)?.[1];
    if (!n || c.introMediaId) continue;
    const pics = [1, 2, 3]
      .map((i) => fileURLToPath(new URL(`./demo-slides/intro${n}-${i}.png`, import.meta.url)))
      .filter((f) => existsSync(f));
    const [a] = await db
      .insert(mediaAssets)
      .values({
        kind: "video",
        name: `تعريف ${c.name} (نموذج).mp4`,
        provider: "local",
        ref: "-",
        status: "processing",
      })
      .returning();
    // الشرائح تتبدل بتلاشي خفيف
    const fade = pics
      .slice(1)
      .map(
        (_, i) =>
          `[${i ? `x${i}` : "0:v"}][${i + 1}:v]xfade=transition=fade:duration=0.6:offset=${(SEC - 0.6) * (i + 1)}[x${i + 1}]`,
      )
      .join(";");
    const r = spawnSync("ffmpeg", [
      "-y",
      "-v",
      "error",
      ...pics.flatMap((p) => ["-loop", "1", "-framerate", "15", "-t", String(SEC), "-i", p]),
      "-f",
      "lavfi",
      "-t",
      String(pics.length * SEC - (pics.length - 1) * 0.6),
      "-i",
      "anullsrc=r=44100:cl=stereo",
      "-filter_complex",
      fade,
      "-map",
      `[x${pics.length - 1}]`,
      "-map",
      `${pics.length}:a`,
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-f",
      "mp4",
      path.join(root, "incoming", a.id),
    ]);
    if (r.status) {
      await db.delete(mediaAssets).where(eq(mediaAssets.id, a.id));
      throw new Error(r.stderr?.toString() || "ffmpeg");
    }
    await transcode(a);
    await db.update(courses).set({ introMediaId: a.id }).where(eq(courses.id, c.id));
  }
  await db.insert(settings).values({ key: K, value: 1 });
  console.log("انضاف فيديو تعريفي نموذج للمواد");
}
