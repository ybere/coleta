-- Adopt any orphan tenant ids left behind by dev-auth: give them a real companies row so the
-- constraints below hold over existing data. Fresh databases select zero rows and skip this.
INSERT INTO companies (id, name)
SELECT DISTINCT company_id, 'Migrated company' FROM localities
ON CONFLICT (id) DO NOTHING;
--> statement-breakpoint
INSERT INTO companies (id, name)
SELECT DISTINCT company_id, 'Migrated company' FROM producers
ON CONFLICT (id) DO NOTHING;
--> statement-breakpoint
ALTER TABLE "localities" ADD CONSTRAINT "localities_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "producers" ADD CONSTRAINT "producers_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;
