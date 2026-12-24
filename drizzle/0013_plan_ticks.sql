CREATE TABLE "plan_ticks" (
	"user_id" uuid NOT NULL,
	"plan_id" uuid NOT NULL,
	"step" text NOT NULL,
	CONSTRAINT "plan_ticks_user_id_plan_id_step_pk" PRIMARY KEY("user_id","plan_id","step")
);
--> statement-breakpoint
ALTER TABLE "plan_ticks" ADD CONSTRAINT "plan_ticks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_ticks" ADD CONSTRAINT "plan_ticks_plan_id_study_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."study_plans"("id") ON DELETE cascade ON UPDATE no action;