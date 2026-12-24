ALTER TYPE "public"."section_kind" ADD VALUE 'head';--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "sale_price" integer;--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "sale_until" date;