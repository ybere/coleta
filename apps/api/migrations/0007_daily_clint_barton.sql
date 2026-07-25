CREATE TYPE "public"."collection_origin" AS ENUM('driver', 'admin');--> statement-breakpoint
CREATE TYPE "public"."run_status" AS ENUM('in_progress', 'finalized');--> statement-breakpoint
CREATE TABLE "collection_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"company_id" uuid NOT NULL,
	"run_id" uuid,
	"producer_id" uuid,
	"collection_date" date NOT NULL,
	"liters" integer NOT NULL,
	"origin" "collection_origin" NOT NULL,
	"author_id" uuid NOT NULL,
	"supersedes_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"late_entry" boolean DEFAULT false NOT NULL,
	"note" text,
	"locality_id" uuid,
	"lat" double precision,
	"lng" double precision,
	"occurred_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "collection_events_liters_nonnegative" CHECK ("collection_events"."liters" >= 0)
);
--> statement-breakpoint
CREATE TABLE "run_snapshot_producers" (
	"run_id" uuid NOT NULL,
	"producer_id" uuid NOT NULL,
	"producer_name" text NOT NULL,
	"locality_id" uuid NOT NULL,
	"locality_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "run_snapshot_producers_run_id_producer_id_pk" PRIMARY KEY("run_id","producer_id")
);
--> statement-breakpoint
CREATE TABLE "runs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"company_id" uuid NOT NULL,
	"route_id" uuid NOT NULL,
	"route_version_id" uuid,
	"driver_id" uuid NOT NULL,
	"collection_date" date NOT NULL,
	"status" "run_status" DEFAULT 'in_progress' NOT NULL,
	"finalized_at" timestamp with time zone,
	"reopened_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "collection_events" ADD CONSTRAINT "collection_events_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collection_events" ADD CONSTRAINT "collection_events_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collection_events" ADD CONSTRAINT "collection_events_producer_id_producers_id_fk" FOREIGN KEY ("producer_id") REFERENCES "public"."producers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collection_events" ADD CONSTRAINT "collection_events_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collection_events" ADD CONSTRAINT "collection_events_locality_id_localities_id_fk" FOREIGN KEY ("locality_id") REFERENCES "public"."localities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "run_snapshot_producers" ADD CONSTRAINT "run_snapshot_producers_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "run_snapshot_producers" ADD CONSTRAINT "run_snapshot_producers_producer_id_producers_id_fk" FOREIGN KEY ("producer_id") REFERENCES "public"."producers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "run_snapshot_producers" ADD CONSTRAINT "run_snapshot_producers_locality_id_localities_id_fk" FOREIGN KEY ("locality_id") REFERENCES "public"."localities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_route_id_routes_id_fk" FOREIGN KEY ("route_id") REFERENCES "public"."routes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_route_version_id_route_versions_id_fk" FOREIGN KEY ("route_version_id") REFERENCES "public"."route_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_driver_id_users_id_fk" FOREIGN KEY ("driver_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "collection_events_company_date_idx" ON "collection_events" USING btree ("company_id","collection_date");--> statement-breakpoint
CREATE INDEX "collection_events_run_id_idx" ON "collection_events" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "collection_events_producer_date_idx" ON "collection_events" USING btree ("producer_id","collection_date");--> statement-breakpoint
CREATE INDEX "collection_events_supersedes_idx" ON "collection_events" USING gin ("supersedes_ids");--> statement-breakpoint
CREATE INDEX "runs_company_date_idx" ON "runs" USING btree ("company_id","collection_date");--> statement-breakpoint
CREATE INDEX "runs_route_id_idx" ON "runs" USING btree ("route_id");