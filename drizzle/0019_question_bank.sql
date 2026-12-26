ALTER TYPE "public"."question_type" ADD VALUE 'multi';--> statement-breakpoint
CREATE TABLE "bank_exams" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"course_id" uuid NOT NULL,
	"title" text NOT NULL,
	"kind" text DEFAULT 'mock' NOT NULL,
	"minutes" integer DEFAULT 120 NOT NULL,
	"secs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"live" boolean DEFAULT false NOT NULL,
	"is_free" boolean DEFAULT false NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"ref" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bank_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"course_id" uuid NOT NULL,
	"key" text NOT NULL,
	"title" text NOT NULL,
	"secs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"qs" jsonb NOT NULL,
	"ans" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"marks" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"at" integer DEFAULT 0 NOT NULL,
	"limit_sec" integer,
	"score" real DEFAULT 0 NOT NULL,
	"total" real DEFAULT 0 NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"done_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "bank_stats" (
	"user_id" uuid NOT NULL,
	"question_id" uuid NOT NULL,
	"seen" integer DEFAULT 0 NOT NULL,
	"sum" real DEFAULT 0 NOT NULL,
	"ok" boolean DEFAULT false NOT NULL,
	"last_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bank_stats_user_id_question_id_pk" PRIMARY KEY("user_id","question_id")
);
--> statement-breakpoint
CREATE TABLE "pics" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mime" text NOT NULL,
	"bytes" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "questions" ALTER COLUMN "item_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "answers" ADD COLUMN "auto" jsonb;--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "bank_free" integer[] DEFAULT '{}'::integer[] NOT NULL;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "course_id" uuid;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "bank_id" uuid;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "look" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "x" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "chapter" integer;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "level" text DEFAULT 'mid' NOT NULL;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "sources" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "in_final" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "live" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "ref" text;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "bank_exams" ADD CONSTRAINT "bank_exams_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_runs" ADD CONSTRAINT "bank_runs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_runs" ADD CONSTRAINT "bank_runs_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_stats" ADD CONSTRAINT "bank_stats_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_stats" ADD CONSTRAINT "bank_stats_question_id_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."questions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bank_exams_course" ON "bank_exams" USING btree ("course_id","position");--> statement-breakpoint
CREATE INDEX "bank_runs_user" ON "bank_runs" USING btree ("user_id","course_id","started_at");--> statement-breakpoint
CREATE INDEX "bank_stats_question" ON "bank_stats" USING btree ("question_id");--> statement-breakpoint
ALTER TABLE "questions" ADD CONSTRAINT "questions_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questions" ADD CONSTRAINT "questions_bank_id_questions_id_fk" FOREIGN KEY ("bank_id") REFERENCES "public"."questions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "questions_bank" ON "questions" USING btree ("course_id","chapter");--> statement-breakpoint
CREATE INDEX "questions_copy" ON "questions" USING btree ("bank_id");--> statement-breakpoint
CREATE UNIQUE INDEX "questions_ref" ON "questions" USING btree ("course_id","ref");--> statement-breakpoint
ALTER TABLE "questions" ADD CONSTRAINT "questions_home" CHECK ("item_id" IS NOT NULL OR "course_id" IS NOT NULL);--> statement-breakpoint
CREATE TRIGGER undo_log AFTER INSERT OR UPDATE OR DELETE ON "bank_exams" FOR EACH ROW EXECUTE FUNCTION undo_capture();
