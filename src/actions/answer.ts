import { z } from "zod";

/** إجابة الطالب على أي نوع سؤال */
export const answer = z.union([
  z.number().int().min(0).max(20),
  z.string().max(5000),
  z.object({ line: z.number().int().min(0).max(9999), fix: z.string().max(1000) }),
  z.object({ blanks: z.array(z.string().max(600)).max(40) }),
  z.object({ picks: z.array(z.number().int().min(0).max(20)).max(20) }),
  z.object({
    lines: z.array(z.number().int().min(1).max(9999)).max(20),
    fixes: z.record(z.string().regex(/^\d{1,4}$/), z.string().max(1000)),
  }),
  z.object({
    src: z.string().max(40_000),
    files: z.array(z.object({ name: z.string().max(120), code: z.string().max(60_000) })).max(6),
  }),
  z.null(),
]);
