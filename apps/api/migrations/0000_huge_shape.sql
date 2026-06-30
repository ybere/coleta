CREATE TYPE "public"."locality_version_reason" AS ENUM('genesis', 'create-producer', 'move-in', 'move-out', 'set-active');--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "localities" (
	"id" uuid PRIMARY KEY NOT NULL,
	"company_id" uuid NOT NULL,
	"name" text NOT NULL,
	"address" text,
	"lat" double precision,
	"lng" double precision,
	"active" boolean DEFAULT true NOT NULL,
	"current_version_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "locality_versions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"locality_id" uuid NOT NULL,
	"version_no" integer NOT NULL,
	"member_ids" uuid[] NOT NULL,
	"reason" "locality_version_reason" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "producers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"company_id" uuid NOT NULL,
	"name" text NOT NULL,
	"phone" text,
	"locality_id" uuid NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "localities" ADD CONSTRAINT "localities_current_version_id_locality_versions_id_fk" FOREIGN KEY ("current_version_id") REFERENCES "public"."locality_versions"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "locality_versions" ADD CONSTRAINT "locality_versions_locality_id_localities_id_fk" FOREIGN KEY ("locality_id") REFERENCES "public"."localities"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "producers" ADD CONSTRAINT "producers_locality_id_localities_id_fk" FOREIGN KEY ("locality_id") REFERENCES "public"."localities"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "localities_company_id_idx" ON "localities" USING btree ("company_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "locality_versions_locality_id_idx" ON "locality_versions" USING btree ("locality_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "producers_company_id_idx" ON "producers" USING btree ("company_id");