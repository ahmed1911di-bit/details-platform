ALTER TYPE "public"."question_type" ADD VALUE 'essay';--> statement-breakpoint
CREATE TABLE "marketers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"contact" text DEFAULT '' NOT NULL,
	"rate" integer DEFAULT 0 NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "coupons" ADD COLUMN "marketer_id" uuid;--> statement-breakpoint
ALTER TABLE "exam_dates" ADD COLUMN "time" text;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "lesson_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "quizzes" ADD COLUMN "timed" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "study_plans" ADD COLUMN "steps" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "coupons" ADD CONSTRAINT "coupons_marketer_id_marketers_id_fk" FOREIGN KEY ("marketer_id") REFERENCES "public"."marketers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
UPDATE "questions" SET "lesson_ids" = jsonb_build_array("lesson_item_id") WHERE "lesson_item_id" IS NOT NULL;--> statement-breakpoint
UPDATE "quizzes" SET "timed" = false WHERE "interactive";--> statement-breakpoint
INSERT INTO "marketers" ("name") SELECT DISTINCT trim("marketer") FROM "coupons" WHERE trim("marketer") <> '';--> statement-breakpoint
UPDATE "coupons" c SET "marketer_id" = m.id FROM "marketers" m WHERE m.name = trim(c.marketer);--> statement-breakpoint
-- سجل التراجع القديم ما يعرف الأعمدة الجديدة
DELETE FROM "undo_rows";--> statement-breakpoint
DELETE FROM "undo_ops";--> statement-breakpoint
CREATE TRIGGER undo_log AFTER INSERT OR UPDATE OR DELETE ON "marketers" FOR EACH ROW EXECUTE FUNCTION undo_capture();
--> statement-breakpoint
-- الإعادة: عكس التراجع. الإضافة ترجع تنضاف، والحذف يرجع ينحذف، والتعديل يرجع لقيمته الجديدة
CREATE FUNCTION redo_apply(o uuid) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE r undo_rows; f undo_rows; todo bigint[]; later bigint[]; x bigint; total integer; keys text; n integer;
BEGIN
  SELECT coalesce(array_agg(id ORDER BY id), '{}') INTO todo FROM undo_rows WHERE op = o;
  total := cardinality(todo);
  WHILE cardinality(todo) > 0 LOOP
    later := '{}';
    FOREACH x IN ARRAY todo LOOP
      SELECT * INTO r FROM undo_rows WHERE id = x;
      f := r; f.old := r.new; f.new := r.old;
      BEGIN
        IF r.kind = 'INSERT' THEN f.kind := 'DELETE'; PERFORM undo_one(f);
        ELSIF r.kind = 'UPDATE' THEN PERFORM undo_one(f);
        ELSE
          SELECT string_agg(format('t.%1$I = k.%1$I', a.attname), ' and ') INTO keys
            FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey)
            WHERE i.indrelid = r.tbl::regclass AND i.indisprimary;
          EXECUTE format('select count(*) from %1$I t, jsonb_populate_record(null::%1$I, $1) k where %2$s', r.tbl, keys) INTO n USING r.old;
          -- انحذف مع صاحبه بالتسلسل
          IF n > 0 THEN f.kind := 'INSERT'; PERFORM undo_one(f); END IF;
        END IF;
      EXCEPTION WHEN foreign_key_violation THEN later := later || x; END;
    END LOOP;
    IF cardinality(later) = cardinality(todo) THEN RAISE EXCEPTION 'undo_conflict'; END IF;
    todo := later;
  END LOOP;
  RETURN total;
END $$;
--> statement-breakpoint
-- التدريب كان دايمًا سؤال بسؤال، والحين صار خيار
UPDATE "quizzes" SET "one_by_one" = true WHERE "interactive";
