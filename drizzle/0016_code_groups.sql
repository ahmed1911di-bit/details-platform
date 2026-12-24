DROP INDEX "java_files_name";--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "code_groups" jsonb;--> statement-breakpoint
ALTER TABLE "java_files" ADD COLUMN "exercises" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
CREATE INDEX "java_files_item" ON "java_files" USING btree ("item_id","position");--> statement-breakpoint
UPDATE "java_files" SET "exercises" = ARRAY["exercise"] WHERE "exercise" <> '';--> statement-breakpoint
-- نموذج Lab 6: كل اكسرسايز لحاله عشان يبان الشكل
UPDATE "items" i SET "code_groups" = '["Ex1","Ex2","Ex3"]'::jsonb WHERE i."type" = 'code' AND i."title" = 'Lab 6 | ملفات حل Java' AND (SELECT count(DISTINCT j."exercise") FROM "java_files" j WHERE j."item_id" = i."id" AND j."exercise" IN ('Ex1','Ex2','Ex3')) = 3;--> statement-breakpoint
-- سجل التراجع القديم ما يعرف الأعمدة الجديدة
DELETE FROM "undo_ops" WHERE "id" IN (SELECT "op" FROM "undo_rows" WHERE "tbl" IN ('java_files', 'items'));--> statement-breakpoint
DELETE FROM "undo_rows" WHERE "op" NOT IN (SELECT "id" FROM "undo_ops");
