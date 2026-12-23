ALTER TABLE "courses" ADD COLUMN "group_price" integer;--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "group_min" integer DEFAULT 5 NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "badge" text;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "note" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "past_exams" ADD COLUMN "minutes" integer;--> statement-breakpoint
ALTER TABLE "study_plans" ADD COLUMN "section_id" uuid;--> statement-breakpoint
ALTER TABLE "study_plans" ADD COLUMN "body" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "study_plans" ADD CONSTRAINT "study_plans_section_id_sections_id_fk" FOREIGN KEY ("section_id") REFERENCES "public"."sections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_plans" ADD CONSTRAINT "study_plans_section_id_unique" UNIQUE("section_id");