ALTER TYPE "public"."question_type" ADD VALUE 'code';--> statement-breakpoint
CREATE TABLE "undo_ops" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"label" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"undone_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "undo_rows" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"op" uuid NOT NULL,
	"tbl" text NOT NULL,
	"kind" text NOT NULL,
	"old" jsonb,
	"new" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "testimonials" ALTER COLUMN "name" SET DEFAULT '';--> statement-breakpoint
ALTER TABLE "answers" ADD COLUMN "points" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "answers" ADD COLUMN "pending" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "answers" ADD COLUMN "feedback" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "attempts" ADD COLUMN "pending" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "lesson_questions" ADD COLUMN "seen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pending_reviews" ADD COLUMN "seen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "points" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "answer_mode" text DEFAULT 'both' NOT NULL;--> statement-breakpoint
ALTER TABLE "undo_ops" ADD CONSTRAINT "undo_ops_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "undo_ops_user" ON "undo_ops" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "undo_rows_op" ON "undo_rows" USING btree ("op");--> statement-breakpoint
UPDATE "answers" SET "points" = 1 WHERE "correct";
--> statement-breakpoint
CREATE FUNCTION undo_capture() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE o text := current_setting('app.op', true);
BEGIN
  IF o IS NULL OR o = '' THEN RETURN NULL; END IF;
  IF TG_OP = 'UPDATE' AND OLD IS NOT DISTINCT FROM NEW THEN RETURN NULL; END IF;
  INSERT INTO undo_rows (op, tbl, kind, old, new) VALUES (o::uuid, TG_TABLE_NAME, TG_OP,
    CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END, CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END);
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE FUNCTION undo_one(r undo_rows) RETURNS void LANGUAGE plpgsql AS $$
DECLARE keys text; cols text; cur jsonb; skip text[] := ARRAY['notified_at', 'last_seen_at', 'seen_at'];
BEGIN
  IF r.kind = 'DELETE' THEN
    EXECUTE format('insert into %1$I select * from jsonb_populate_record(null::%1$I, $1)', r.tbl) USING r.old;
    RETURN;
  END IF;
  SELECT string_agg(format('t.%1$I = k.%1$I', a.attname), ' and ') INTO keys
    FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey)
    WHERE i.indrelid = r.tbl::regclass AND i.indisprimary;
  EXECUTE format('select to_jsonb(t) from %1$I t, jsonb_populate_record(null::%1$I, $1) k where %2$s', r.tbl, keys) INTO cur USING r.new;
  IF r.tbl = 'notifications' AND cur IS NULL THEN RETURN; END IF;
  IF cur IS NULL OR (r.tbl <> 'notifications' AND (cur - skip) <> (r.new - skip)) THEN RAISE EXCEPTION 'undo_conflict'; END IF;
  IF r.kind = 'INSERT' THEN
    EXECUTE format('delete from %1$I t using jsonb_populate_record(null::%1$I, $1) k where %2$s', r.tbl, keys) USING r.new;
  ELSE
    SELECT string_agg(format('%1$I = v.%1$I', attname), ', ') INTO cols FROM pg_attribute WHERE attrelid = r.tbl::regclass AND attnum > 0 AND NOT attisdropped;
    EXECUTE format('update %1$I t set %3$s from jsonb_populate_record(null::%1$I, $1) k, jsonb_populate_record(null::%1$I, $2) v where %2$s', r.tbl, keys, cols) USING r.new, r.old;
  END IF;
END $$;
--> statement-breakpoint
CREATE FUNCTION undo_apply(o uuid) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE r undo_rows; todo bigint[]; later bigint[]; x bigint; total integer;
BEGIN
  SELECT coalesce(array_agg(id ORDER BY id DESC), '{}') INTO todo FROM undo_rows WHERE op = o;
  total := cardinality(todo);
  -- الحذف المتسلسل يتسجل بترتيب مختلف: اللي ينتظر صف ثاني يرجع نأجله للدورة الجاية
  WHILE cardinality(todo) > 0 LOOP
    later := '{}';
    FOREACH x IN ARRAY todo LOOP
      SELECT * INTO r FROM undo_rows WHERE id = x;
      BEGIN PERFORM undo_one(r); EXCEPTION WHEN foreign_key_violation THEN later := later || x; END;
    END LOOP;
    IF cardinality(later) = cardinality(todo) THEN RAISE EXCEPTION 'undo_conflict'; END IF;
    todo := later;
  END LOOP;
  RETURN total;
END $$;
--> statement-breakpoint
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['users','staff_permissions','courses','terms','sections','folders','items','item_files','timestamps','java_files','past_exams','exam_videos','quizzes','questions','attempts','answers','pending_reviews','mistakes','coupons','enrollments','progress','favorites','html_states','notes','watch_days','replay_events','survey_questions','survey_responses','announcements','lesson_questions','study_plans','exam_dates','testimonials','notifications','settings','media_assets'] LOOP
    EXECUTE format('CREATE TRIGGER undo_log AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION undo_capture()', t);
  END LOOP;
END $$;
