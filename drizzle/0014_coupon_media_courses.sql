ALTER TABLE "coupons" ADD COLUMN "course_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "media_assets" ADD COLUMN "course_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
-- سجل التراجع القديم لهذين الجدولين ما يعرف العمود الجديد
DELETE FROM "undo_ops" WHERE "id" IN (SELECT "op" FROM "undo_rows" WHERE "tbl" IN ('coupons', 'media_assets'));--> statement-breakpoint
DELETE FROM "undo_rows" WHERE "op" NOT IN (SELECT "id" FROM "undo_ops");
