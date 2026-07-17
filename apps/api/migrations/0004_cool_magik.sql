CREATE TYPE "public"."route_quality_evidence" AS ENUM('none', 'photo', 'video');--> statement-breakpoint
CREATE TYPE "public"."route_quality_test_type" AS ENUM('temperature', 'alizarol', 'ph');--> statement-breakpoint
CREATE TYPE "public"."route_version_reason" AS ENUM('init', 'compose');--> statement-breakpoint
CREATE TYPE "public"."route_weekday" AS ENUM('monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday');--> statement-breakpoint
CREATE TABLE "route_quality_tests" (
	"route_id" uuid NOT NULL,
	"type" "route_quality_test_type" NOT NULL,
	"enabled" boolean NOT NULL,
	"evidence" "route_quality_evidence" NOT NULL,
	CONSTRAINT "route_quality_tests_route_id_type_pk" PRIMARY KEY("route_id","type")
);
--> statement-breakpoint
CREATE TABLE "route_versions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"route_id" uuid NOT NULL,
	"version_no" integer NOT NULL,
	"locality_ids" uuid[] NOT NULL,
	"reason" "route_version_reason" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "route_versions_route_id_version_no_uq" UNIQUE("route_id","version_no")
);
--> statement-breakpoint
CREATE TABLE "routes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"company_id" uuid NOT NULL,
	"name" text NOT NULL,
	"weekday" "route_weekday" NOT NULL,
	"driver_id" uuid NOT NULL,
	"substitute_driver_id" uuid,
	"current_version_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "route_quality_tests" ADD CONSTRAINT "route_quality_tests_route_id_routes_id_fk" FOREIGN KEY ("route_id") REFERENCES "public"."routes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "route_versions" ADD CONSTRAINT "route_versions_route_id_routes_id_fk" FOREIGN KEY ("route_id") REFERENCES "public"."routes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routes" ADD CONSTRAINT "routes_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routes" ADD CONSTRAINT "routes_driver_id_users_id_fk" FOREIGN KEY ("driver_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routes" ADD CONSTRAINT "routes_substitute_driver_id_users_id_fk" FOREIGN KEY ("substitute_driver_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routes" ADD CONSTRAINT "routes_current_version_id_route_versions_id_fk" FOREIGN KEY ("current_version_id") REFERENCES "public"."route_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "route_versions_route_id_idx" ON "route_versions" USING btree ("route_id");--> statement-breakpoint
CREATE INDEX "routes_company_id_idx" ON "routes" USING btree ("company_id");