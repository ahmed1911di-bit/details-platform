ALTER TABLE "bank_exams" ADD COLUMN "exam_kind" text DEFAULT 'Final' NOT NULL;--> statement-breakpoint
ALTER TABLE "past_exams" ADD COLUMN "bank_exam_id" uuid;--> statement-breakpoint
ALTER TABLE "past_exams" ADD CONSTRAINT "past_exams_bank_exam_id_bank_exams_id_fk" FOREIGN KEY ("bank_exam_id") REFERENCES "public"."bank_exams"("id") ON DELETE set null ON UPDATE no action;