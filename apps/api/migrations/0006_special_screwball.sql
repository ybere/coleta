ALTER TABLE "media_assets" RENAME TO "media";--> statement-breakpoint
ALTER TABLE "media" DROP CONSTRAINT "media_assets_company_id_companies_id_fk";
--> statement-breakpoint
DROP INDEX "media_assets_company_id_idx";--> statement-breakpoint
ALTER TABLE "companies" ADD COLUMN "logo_key" text;--> statement-breakpoint
ALTER TABLE "companies" ADD COLUMN "logo_status" "media_status";--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "photo_key" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "photo_status" "media_status";--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "key" text;--> statement-breakpoint
ALTER TABLE "media" ADD CONSTRAINT "media_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "media_company_id_idx" ON "media" USING btree ("company_id");--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "photo_media_id";