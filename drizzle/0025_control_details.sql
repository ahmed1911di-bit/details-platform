CREATE TABLE "media_folders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"parent_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "ua" text;--> statement-breakpoint
ALTER TABLE "groups" ADD COLUMN "title" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "groups" ADD COLUMN "note" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "groups" ADD COLUMN "updated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "media_assets" ADD COLUMN "folder_id" uuid;--> statement-breakpoint
ALTER TABLE "media_folders" ADD CONSTRAINT "media_folders_parent_id_media_folders_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."media_folders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_folder_id_media_folders_id_fk" FOREIGN KEY ("folder_id") REFERENCES "public"."media_folders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE TRIGGER undo_log AFTER INSERT OR UPDATE OR DELETE ON "media_folders" FOR EACH ROW EXECUTE FUNCTION undo_capture();--> statement-breakpoint
-- سجل التراجع القديم ما يعرف الأعمدة الجديدة
UPDATE undo_rows SET old = CASE WHEN old IS NOT NULL THEN old || '{"folder_id":null}' END,
  new = CASE WHEN new IS NOT NULL THEN new || '{"folder_id":null}' END WHERE tbl = 'media_assets' AND NOT coalesce(old, new) ? 'folder_id';--> statement-breakpoint
UPDATE undo_rows SET old = CASE WHEN old IS NOT NULL THEN old || '{"ordered":false}' END,
  new = CASE WHEN new IS NOT NULL THEN new || '{"ordered":false}' END WHERE tbl = 'study_plans' AND NOT coalesce(old, new) ? 'ordered';
