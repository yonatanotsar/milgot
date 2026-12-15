CREATE TABLE "discovered_urls" (
	"url" text PRIMARY KEY NOT NULL,
	"source_id" uuid,
	"result" text NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "discovered_urls" ADD CONSTRAINT "discovered_urls_source_id_discovery_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."discovery_sources"("id") ON DELETE set null ON UPDATE no action;