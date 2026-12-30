ALTER TABLE "folders" ADD COLUMN "hidden" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "hidden" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "sections" ADD COLUMN "hidden" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "study_plans" ADD COLUMN "hidden" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- kind::text: القيمة head انضافت في ترحيل سابق ضمن نفس العملية، وPostgreSQL 16 وأقدم ترفض استخدامها قبل ما تنحفظ
CREATE FUNCTION section_off(sid uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT coalesce((SELECT s.hidden OR (s.kind <> 'end' AND coalesce((SELECT h.hidden FROM sections h
    WHERE h.course_id = s.course_id AND h.kind::text = 'head' AND h.position <= s.position
    ORDER BY h.position DESC LIMIT 1), false)) FROM sections s WHERE s.id = sid), false)
$$;
--> statement-breakpoint
CREATE FUNCTION item_off(iid uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT coalesce((SELECT i.hidden OR section_off(i.section_id) OR EXISTS (SELECT 1 FROM folders f
    LEFT JOIN folders p ON p.id = f.parent_id WHERE f.id = i.folder_id AND (f.hidden OR p.hidden))
    FROM items i WHERE i.id = iid), false)
$$;
--> statement-breakpoint
UPDATE undo_rows SET old = CASE WHEN old IS NOT NULL THEN old || '{"hidden":false}' END,
  new = CASE WHEN new IS NOT NULL THEN new || '{"hidden":false}' END
WHERE tbl IN ('sections', 'folders', 'items', 'study_plans');
