ALTER TABLE "folders" ADD COLUMN "parent_id" uuid;--> statement-breakpoint
ALTER TABLE "folders" ADD CONSTRAINT "folders_parent_id_folders_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."folders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- سجل التراجع القديم ما يعرف العمود الجديد
DELETE FROM "undo_ops" WHERE "id" IN (SELECT "op" FROM "undo_rows" WHERE "tbl" = 'folders');--> statement-breakpoint
DELETE FROM "undo_rows" WHERE "op" NOT IN (SELECT "id" FROM "undo_ops");
