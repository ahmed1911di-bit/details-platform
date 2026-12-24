ALTER TABLE "courses" ADD COLUMN "alerts_url" text DEFAULT '' NOT NULL;--> statement-breakpoint
-- الدكتور للكويزات فقط، وما فيه تصنيف بالشعبة
UPDATE "past_exams" SET "doctor" = CASE WHEN "kind" = 'Quiz' AND "doctor" = 'شعبة 171' THEN 'دكتور تجريبي' ELSE '' END WHERE "doctor" <> '' AND ("kind" <> 'Quiz' OR "doctor" LIKE '%شعبة%');--> statement-breakpoint
-- سجل التراجع القديم ما يعرف العمود الجديد
DELETE FROM "undo_ops" WHERE "id" IN (SELECT "op" FROM "undo_rows" WHERE "tbl" IN ('courses', 'past_exams'));--> statement-breakpoint
DELETE FROM "undo_rows" WHERE "op" NOT IN (SELECT "id" FROM "undo_ops");
